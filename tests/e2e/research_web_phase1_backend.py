"""Isolated ephemeral FastAPI backend for Research Web UI Phase 1 E2E tests.

Never touches resident user data, ~/.research-workbench, OS Keychain, or ports
3081/8088. All outbound non-loopback sockets and DNS lookups are blocked.
"""

import argparse
import asyncio
import ipaddress
import json
import logging
import os
import socket
import sys
import tempfile
from pathlib import Path
from typing import Any

PROJECT = Path(__file__).resolve().parents[2]
log = logging.getLogger("phase1_e2e_backend")


class MemoryCredentials:
    """Writable in-memory keyring double; never touches OS Keychain or disk secrets."""

    def __init__(self) -> None:
        self.values: dict[tuple[str, str], str] = {}

    def get_password(self, service: str, account: str) -> str | None:
        return self.values.get((service, account))

    def set_password(self, service: str, account: str, password: str) -> None:
        self.values[(service, account)] = password

    def delete_password(self, service: str, account: str) -> None:
        self.values.pop((service, account), None)


def isolate(root: Path, output: Path) -> tuple[MemoryCredentials, list[str]]:
    """Configure isolated env, loopback-only network guards, and memory keyring."""
    home_dir = root / "home"
    data_dir = root / "data"
    work_dir = root / "runtime" / "work"
    home_dir.mkdir(parents=True, exist_ok=True)
    data_dir.mkdir(parents=True, exist_ok=True)
    work_dir.mkdir(parents=True, exist_ok=True)
    (output / "backend-logs").mkdir(parents=True, exist_ok=True)

    os.environ.clear()
    os.environ.update(
        PATH=os.defpath,
        PYTHONIOENCODING="utf-8",
        HOME=str(home_dir),
        RESEARCH_DATA_HOME=str(data_dir),
        RESEARCH_FRAMEWORK_COLLECTORS_ENABLED="0",
        RESEARCH_AUTOMATIONS_ENABLED="1",
        RESEARCH_MCP_RUNTIME_ENABLED="0",
        LOG_DIR=str(output / "backend-logs"),
    )

    handler = logging.FileHandler(output / "backend-logs" / "phase1_backend.log")
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.addHandler(handler)
    log.setLevel(logging.INFO)

    original_connect = socket.socket.connect
    original_connect_ex = socket.socket.connect_ex
    original_dns = socket.getaddrinfo
    blocked: list[str] = []

    def loopback(host: str | None) -> bool:
        if host in {None, "localhost"}:
            return True
        try:
            return ipaddress.ip_address(host).is_loopback
        except ValueError:
            return False

    def connect(sock: socket.socket, address: Any) -> Any:
        if not isinstance(address, tuple) or len(address) < 1 or not loopback(address[0]):
            blocked.append("non_loopback_connect")
            log.error("phase1_fixture_outbound_socket_denied")
            raise RuntimeError("fixture_outbound_socket_denied")
        return original_connect(sock, address)

    def connect_ex(sock: socket.socket, address: Any) -> int:
        if not isinstance(address, tuple) or len(address) < 1 or not loopback(address[0]):
            blocked.append("non_loopback_connect_ex")
            log.error("phase1_fixture_outbound_socket_denied")
            raise RuntimeError("fixture_outbound_socket_denied")
        return original_connect_ex(sock, address)

    def dns(host: Any, *args: Any, **kwargs: Any) -> Any:
        if not loopback(host):
            blocked.append("non_loopback_dns")
            log.error("phase1_fixture_outbound_dns_denied")
            raise RuntimeError("fixture_outbound_dns_denied")
        return original_dns(host, *args, **kwargs)

    socket.socket.connect = connect  # type: ignore[method-assign]
    socket.socket.connect_ex = connect_ex  # type: ignore[method-assign]
    socket.getaddrinfo = dns

    import keyring
    import keyring.core

    memory = MemoryCredentials()
    keyring.get_password = memory.get_password
    keyring.set_password = memory.set_password
    keyring.delete_password = memory.delete_password
    keyring.get_keyring = lambda: memory  # type: ignore[assignment]
    keyring.core.get_keyring = lambda: memory  # type: ignore[assignment]
    return memory, blocked


def server_config(app: Any) -> Any:
    """Use Python asyncio loop so socket/DNS monkeypatches cover async I/O."""
    import uvicorn

    return uvicorn.Config(
        app, loop="asyncio", lifespan="off", access_log=False, log_level="warning"
    )


def network_check(root: Path, output: Path) -> None:
    """Prove guards reject non-loopback operations before OS socket calls."""
    underlying: list[str] = []

    def tripwire(*_args: Any, **_kwargs: Any) -> Any:
        underlying.append("socket_or_dns_reached")
        raise AssertionError("network_guard_did_not_intercept")

    socket.socket.connect = tripwire  # type: ignore[method-assign]
    socket.socket.connect_ex = tripwire  # type: ignore[method-assign]
    socket.getaddrinfo = tripwire
    _memory, blocked = isolate(root, output)
    config = server_config(None)
    assert config.loop == "asyncio"
    loop = config.get_loop_factory()()
    try:
        try:
            loop.run_until_complete(loop.create_connection(asyncio.Protocol, "203.0.113.1", 9))
        except RuntimeError as exc:
            assert str(exc) == "fixture_outbound_socket_denied"
        else:
            raise AssertionError("asyncio_outbound_connect_not_denied")
        try:
            loop.run_until_complete(loop.getaddrinfo("outside.invalid", 443))
        except RuntimeError as exc:
            assert str(exc) == "fixture_outbound_dns_denied"
        else:
            raise AssertionError("asyncio_outbound_dns_not_denied")
        assert underlying == []
        print(
            json.dumps(
                {
                    "fixture": True,
                    "network_check": "passed",
                    "blocked": blocked,
                    "underlying_network_calls": len(underlying),
                }
            ),
            flush=True,
        )
    finally:
        loop.run_until_complete(loop.shutdown_default_executor())
        loop.close()


class Phase1NativeRuntime:
    """Stateful native DSH transport double for E2E verification."""

    runtime_instance_id = "fixture"

    def __init__(self, expected_cwd: Path, *, qa_enabled: bool = False) -> None:
        self.expected_cwd = expected_cwd
        self.qa_enabled = qa_enabled
        self.calls: list[tuple[str, Any]] = []
        self.credentials: dict[str, str] = {"RESEARCH_DSH_API_KEY": "fixture-initial-key"}
        self.tabbit_online_instances = 1
        self.tabbit_selected_instance = "ABCDEF0123456789"
        self.tabbit_instances = [
            {
                "id": "ABCDEF0123456789",
                "name": "Tabbit Main",
                "online": True,
            }
        ]
        self.model_test_mode = "pass"  # "pass" | "auth_failed" | "timeout"
        self.service_ref: Any = None

    async def rpc(self, method: str, payload: dict[str, Any]) -> dict[str, Any]:
        self.calls.append((method, payload))
        if method == "host.describe":
            return {
                "version": "0.9.42-e2e",
                "model": "deepseek-chat",
                "provider": "deepseek-official",
                "cwd": str(self.expected_cwd.resolve()),
            }
        if method == "llm.models":
            return {
                "groups": [
                    {
                        "id": "deepseek-official",
                        "models": [
                            {"id": "deepseek-chat"},
                            {"id": "deepseek-reasoner"},
                            {"id": "deepseek-flash"},
                        ],
                    }
                ],
                "failures": [],
            }
        if method == "credentials.describe":
            refs = payload.get("refs") or []
            return {
                "credentials": {
                    ref: {
                        "configured": ref in self.credentials,
                        "writable": True,
                        "source": "system-keychain",
                    }
                    for ref in refs
                }
            }
        if method == "credentials.set":
            ref = str(payload["ref"])
            self.credentials[ref] = str(payload["value"])
            return {"accepted": True}
        if method == "credentials.unset":
            ref = str(payload["ref"])
            self.credentials.pop(ref, None)
            return {"accepted": True}
        if method == "session.list":
            return {"items": []}
        if method == "subagent.list":
            return {"entries": []}
        if method == "skill.list":
            return {"skills": []}
        if method in {"session.create", "session.prompt", "session.cancel"}:
            return {"accepted": True}
        return {"accepted": True}

    async def history(self, sid: str) -> list[dict[str, Any]]:
        if self.service_ref is not None:
            self.service_ref.running[sid] = False
            if sid in self.service_ref.store.data.get("sessions", {}):
                self.service_ref.store.data["sessions"][sid]["status"] = (
                    "failed" if self.model_test_mode != "pass" else "completed"
                )
        if self.model_test_mode == "auth_failed":
            return [
                {
                    "event": {
                        "seq": 1,
                        "type": "turn/end",
                        "data": {
                            "reason": {"kind": "error", "error": {"message": "401 invalid api key"}}
                        },
                    }
                }
            ]
        if self.model_test_mode == "timeout":
            return [
                {
                    "event": {
                        "seq": 1,
                        "type": "turn/end",
                        "data": {
                            "reason": {"kind": "error", "error": {"message": "request timed out"}}
                        },
                    }
                }
            ]
        return [
            {
                "event": {
                    "seq": 1,
                    "type": "assistant/message",
                    "data": {
                        "turn": 1,
                        "step": 1,
                        "message": {"content": [{"type": "text", "text": "模型生成测试完成。"}]},
                    },
                }
            },
            {"event": {"seq": 2, "type": "turn/end", "data": {"reason": {"kind": "completed"}}}},
        ]

    async def plugin_json(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        self.calls.append(
            (f"plugin:{method}", {"path": path, "params": params, "payload": payload})
        )
        if path == "/research/tabbit/status":
            return {
                "status": (
                    "ready" if self.tabbit_online_instances == 1 else "instance_selection_required"
                ),
                "pluginVersion": "0.3.4",
                "browserVersion": "1.13.23",
                "launcherPresent": True,
                "onlineInstances": self.tabbit_online_instances,
                "selectedInstance": (
                    self.tabbit_selected_instance if self.tabbit_online_instances == 1 else None
                ),
                "instances": self.tabbit_instances,
            }
        if path == "/research/tabbit/access":
            return {"accepted": True}
        if path == "/research/tabbit/tabs":
            return {"instanceId": self.tabbit_selected_instance, "tabs": []}
        raise AssertionError(f"Unexpected plugin_json path: {path}")

    async def close(self) -> None:
        return None


def patch_credential_backends(memory: MemoryCredentials) -> None:
    """Patch all imported Research Web credential backend lookups to use memory."""
    from app.research_web import credential_backend

    for module in list(sys.modules.values()):
        if (
            module
            and getattr(module, "__name__", "").startswith("app.research_web")
            and hasattr(module, "default_credential_backend")
        ):
            module.default_credential_backend = lambda: memory
    for cls in (
        credential_backend.SystemKeyringBackend,
        credential_backend.PrivateFileCredentialBackend,
    ):
        cls.get_password = lambda _self, s, a: memory.get_password(s, a)  # type: ignore[method-assign]
        cls.set_password = lambda _self, s, a, v: memory.set_password(s, a, v)  # type: ignore[method-assign]
        cls.delete_password = lambda _self, s, a: memory.delete_password(s, a)  # type: ignore[method-assign]


def build_fixture(root: Path, output: Path, *, qa_enabled: bool = False) -> tuple[Any, Any, Any]:
    """Instantiate real ResearchService + FastAPI app with isolated doubles."""
    memory, blocked = isolate(root, output)
    sys.path.insert(0, str(PROJECT))

    from fastapi import Request

    from app.research_web import main as web_main
    from app.research_web.mcp_runtime.service import MCPRuntimeService
    from app.research_web.service import ResearchService
    from app.research_web.store import Store

    patch_credential_backends(memory)

    expected_cwd = root / "runtime" / "work"
    native = Phase1NativeRuntime(expected_cwd, qa_enabled=qa_enabled)
    store = Store(root / "store")
    research = ResearchService(
        native,
        store,
        owned=True,
        expected_cwd=expected_cwd,
        mcp_runtime=MCPRuntimeService(enabled=False),
        mcp_keyring_backend=memory,
        delivery_keyring_backend=memory,
        auto_probe_on_start=False,
    )
    research.connected = {"mux", "host"}
    research._model_tools_verified = lambda _sid=None: True
    native.service_ref = research

    app = web_main.create_app(research)
    app.state.research = research

    @app.get("/__fixture/ready")
    def fixture_ready() -> dict[str, Any]:
        return {
            "fixture": True,
            "lifespan": "off",
            "loop": "asyncio",
            "blocked_outbound": blocked,
        }

    @app.post("/__fixture/tabbit")
    async def fixture_tabbit(request: Request) -> dict[str, Any]:
        body = await request.json()
        if "online_instances" in body:
            native.tabbit_online_instances = int(body["online_instances"])
        if "instances" in body:
            native.tabbit_instances = list(body["instances"])
        if "selected_instance" in body:
            native.tabbit_selected_instance = body["selected_instance"]
        return {
            "online_instances": native.tabbit_online_instances,
            "instances": native.tabbit_instances,
        }

    @app.post("/__fixture/model-test")
    async def fixture_model_test(request: Request) -> dict[str, Any]:
        body = await request.json()
        if "mode" in body:
            native.model_test_mode = str(body["mode"])
        return {"mode": native.model_test_mode}

    log.info("phase1_backend_ready lifespan=off collectors=off mcp=disabled")
    return app, research, native


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--self-check", action="store_true")
    parser.add_argument("--network-check", action="store_true")
    parser.add_argument("--qa", action="store_true")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="rwb-phase1-backend-") as directory:
        root = Path(directory)
        if args.network_check:
            network_check(root, args.output)
            return
        app, _research, _native = build_fixture(root, args.output, qa_enabled=args.qa)
        if args.self_check:
            from fastapi.testclient import TestClient

            client = TestClient(app)
            try:
                rt = client.get("/api/research/runtime")
                rt.raise_for_status()
                rt_json = rt.json()
                assert rt_json["connected"] is True
                assert rt_json["health_check_passed"] is True
                res = client.get("/api/research/resident")
                res.raise_for_status()
                ready = client.get("/__fixture/ready").json()
                assert ready["blocked_outbound"] == []
                print(
                    json.dumps(
                        {
                            "fixture": True,
                            "self_check": "passed",
                            "connected": rt_json["connected"],
                            "owned_runtime": rt_json["owned_runtime"],
                        }
                    ),
                    flush=True,
                )
            finally:
                client.close()
            return

        import uvicorn

        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen(128)
            port = listener.getsockname()[1]
            print("RWB_PHASE1_BACKEND_READY " + json.dumps({"port": port}), flush=True)
            uvicorn.Server(server_config(app)).run(sockets=[listener])


if __name__ == "__main__":
    main()

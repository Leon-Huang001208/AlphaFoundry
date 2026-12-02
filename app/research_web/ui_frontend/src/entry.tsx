import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import './styles/shell.css';

export { createWorkbench } from './workbench';

export {
  Badge, Button, Field, GlassCard, GlassModal, GlassSurface, SecretInput, SegmentedControl,
  Select, StateView, StatusBanner, Tabs, ToggleSwitch,
} from './components';
export type {
  ButtonVariant, ControlSize, SurfaceElevation, Tone,
} from './components';

export const SHELL_VERSION = '0.1.0';
export const SHELL_HEALTH_MARKER = 'rwb-shell-ready';

export interface ResearchShellProps {
  marker?: string;
  children?: ReactNode;
}

export interface ResearchShellHandle {
  version: string;
  marker: string;
  render: (props?: ResearchShellProps) => void;
  dispose: () => void;
}

export function getShellHealth() {
  return {
    ready: true,
    version: SHELL_VERSION,
    marker: SHELL_HEALTH_MARKER,
  } as const;
}

function ShellBootstrap({ marker = SHELL_HEALTH_MARKER, children }: ResearchShellProps) {
  return (
    <div className="rwb-shell-root" data-shell-version={SHELL_VERSION} data-shell-marker={marker}>
      {children ?? null}
    </div>
  );
}

export function mountResearchShell(
  element: HTMLElement,
  initialProps: ResearchShellProps = {},
): ResearchShellHandle {
  const root: Root = createRoot(element);
  let currentProps = initialProps;
  const paint = (nextProps: ResearchShellProps = currentProps) => {
    currentProps = nextProps;
    root.render(<ShellBootstrap {...currentProps} />);
  };
  paint(initialProps);
  return {
    version: SHELL_VERSION,
    marker: SHELL_HEALTH_MARKER,
    render: paint,
    dispose: () => root.unmount(),
  };
}

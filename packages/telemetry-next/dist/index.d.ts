import React from "react";
import { identify, trackEvent as coreTrackEvent, screen as coreScreen, getSessionId, endSession, type TelemetryConfig } from "@telemetry-tracker/core";
export type TelemetryNextConfig = TelemetryConfig;
export declare function init(config: TelemetryNextConfig): void;
export declare function shutdown(): void;
export { identify, coreTrackEvent as trackEvent, coreScreen as screen, getSessionId, endSession, };
export declare function trackError(error: Error, context?: Record<string, unknown>): void;
export declare function useTelemetryRouter(pathname: string): void;
type ErrorBoundaryProps = {
    children: React.ReactNode;
    fallback?: React.ReactNode;
};
type ErrorBoundaryState = {
    hasError: boolean;
};
export declare class TelemetryErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
    constructor(props: ErrorBoundaryProps);
    static getDerivedStateFromError(): ErrorBoundaryState;
    componentDidCatch(error: Error): void;
    render(): React.ReactNode;
}
/**
 * Starts the SDK on mount. It keeps running after the provider unmounts: when a render crash
 * replaces the page, React unmounts the provider before the browser reports the error.
 * Call `shutdown()` to stop it.
 */
export declare function TelemetryProvider({ config, children, }: {
    config: TelemetryNextConfig;
    children: React.ReactNode;
}): import("react/jsx-runtime").JSX.Element;
export declare function useTrackPage(pathname: string): void;

"""OpenTelemetry setup for Warden WMS.

Call configure_telemetry() once at application startup.

Environment variables:
  OTEL_EXPORTER_OTLP_ENDPOINT  — OTLP gRPC endpoint (default: http://otel-collector:4317)
  OTEL_SERVICE_NAME            — service name (default: warden-wms)
  OTEL_ENABLED                 — set to "false" to disable entirely (default: true)
"""
import os

OTEL_ENABLED = os.getenv("OTEL_ENABLED", "true").lower() != "false"
OTEL_ENDPOINT = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://otel-collector:4317")
SERVICE_NAME = os.getenv("OTEL_SERVICE_NAME", "warden-wms")


def configure_telemetry(fastapi_app=None) -> None:
    """Configure OpenTelemetry tracing and metrics.

    No-ops gracefully if opentelemetry packages are not installed or
    OTEL_ENABLED=false.
    """
    if not OTEL_ENABLED:
        return

    try:
        _setup_tracing(fastapi_app)
    except ImportError:
        # opentelemetry packages not installed — silently skip
        pass


def _setup_tracing(fastapi_app=None) -> None:
    from opentelemetry import trace
    from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor

    resource = Resource.create({"service.name": SERVICE_NAME})
    provider = TracerProvider(resource=resource)

    exporter = OTLPSpanExporter(endpoint=OTEL_ENDPOINT, insecure=True)
    provider.add_span_processor(BatchSpanProcessor(exporter))
    trace.set_tracer_provider(provider)

    if fastapi_app is not None:
        try:
            from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor

            FastAPIInstrumentor.instrument_app(fastapi_app)
        except ImportError:
            pass

    try:
        from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor

        SQLAlchemyInstrumentor().instrument()
    except ImportError:
        pass

import { z } from "zod";
import { SIMULATED_FAILURE_TEXT, SIMULATED_SUCCESS_TEXT } from "@/core/sachet";

/**
 * The demo delivery adapter: the ONLY delivery path in Sachet (ARCHITECTURE D7/§8, docs/sachet/NOTIFICATION_SIMULATION.md).
 *
 * It is a pure function. It imports nothing that can reach a network, a file, a queue or a messaging service,
 * and it never reads environment variables: there is no setting that could switch it to a real provider. It
 * returns delivery records for the caller to store in demo_deliveries (whose CHECK constraints also force
 * channel = 'demo' and adapter = 'demo').
 *
 * test/sachet/delivery.test.ts checks that this file imports only zod and core wording, that calling it makes
 * no network request, and that no SMS, email, push or broadcast package is installed.
 */

/** Fixed, frozen configuration. Not read from env, not configurable at runtime. */
export const DEMO_DELIVERY_CONFIG = Object.freeze({ mode: "demo", channel: "demo", adapter: "demo" } as const);

const DemoConfig = z.object({ mode: z.literal("demo"), channel: z.literal("demo"), adapter: z.literal("demo") }).strict();
export type DemoConfig = z.infer<typeof DemoConfig>;

/** Channels that exist in the real world and are refused by name, so a refusal is explicit, never a silent no-op. */
export const PROHIBITED_CHANNELS = ["sms", "cell_broadcast", "email", "push", "whatsapp", "voice", "webhook", "dispatch", "telegram", "viber", "siren"] as const;

export class DeliveryRefused extends Error {
  constructor(
    public code: "invalid_demo_configuration" | "real_transport_refused",
    message: string,
  ) {
    super(message);
  }
}

/** Throws unless the configuration is exactly the frozen demo configuration. Fails closed on anything else. */
export function assertDemoConfig(config: unknown): asserts config is DemoConfig {
  const r = DemoConfig.safeParse(config);
  if (!r.success) throw new DeliveryRefused("invalid_demo_configuration", "Demo-only configuration could not be established, so nothing was delivered.");
}

/** Any request for a non-demo channel is refused. There is no code path that could fulfil one. */
export function refuseNonDemoChannel(channel: string): void {
  if (channel !== "demo") throw new DeliveryRefused("real_transport_refused", `Real message delivery ("${channel.slice(0, 40)}") does not exist in Sachet and is refused.`);
}

export type SimulatedFailure = "none" | "adapter_failure" | "partial_failure";

export interface DemoTarget {
  areaId: string;
  areaName: string;
}

export interface SimulatedDelivery {
  areaId: string;
  channel: "demo";
  adapter: "demo";
  status: "simulated_sent" | "simulated_failed";
  audienceLabel: string;
  attemptedAt: string;
  completedAt: string;
  failureReason: string | null;
  note: string;
}

/**
 * Simulates delivery to aggregate demonstration audiences (one per target area; no recipients, no contact
 * data). `failure` lets a demonstrator show how failures are recorded; it never affects a real system.
 */
export function simulateDemoDelivery(
  targets: DemoTarget[],
  opts: { failure?: SimulatedFailure; now?: Date; config?: unknown; channel?: string } = {},
): SimulatedDelivery[] {
  assertDemoConfig(opts.config ?? DEMO_DELIVERY_CONFIG);
  refuseNonDemoChannel(opts.channel ?? "demo");
  const at = (opts.now ?? new Date()).toISOString();
  return targets.map((t, i) => {
    const failed = opts.failure === "adapter_failure" || (opts.failure === "partial_failure" && i % 2 === 1) || (opts.failure === "partial_failure" && targets.length === 1);
    return {
      areaId: t.areaId,
      channel: "demo",
      adapter: "demo",
      status: failed ? "simulated_failed" : "simulated_sent",
      audienceLabel: `Demonstration audience: ${t.areaName} (aggregate area target, no recipients)`,
      attemptedAt: at,
      completedAt: at,
      failureReason: failed ? "Simulated adapter failure, requested by the demonstrator. No real system was involved." : null,
      note: failed ? SIMULATED_FAILURE_TEXT : SIMULATED_SUCCESS_TEXT,
    };
  });
}

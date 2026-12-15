"use client";

import { useActionState, useState, useTransition } from "react";

import { saveAlertsAction, sendTestDigestAction, type AlertsFormState } from "@/app/(app)/settings/alerts/actions";

interface AlertsFormProps {
  readonly enabled: boolean;
  readonly recipients: readonly string[];
  readonly hasSlackWebhook: boolean;
  readonly emailAvailable: boolean;
}

const INPUT = "rounded border border-rule bg-surface px-2.5 py-1.5 text-ink";

export function AlertsForm({ enabled, recipients, hasSlackWebhook, emailAvailable }: AlertsFormProps) {
  const [state, action, saving] = useActionState<AlertsFormState, FormData>(saveAlertsAction, {});
  const [test, setTest] = useState<AlertsFormState>({});
  const [testing, startTest] = useTransition();

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <form action={action} className="flex flex-col gap-5">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="enabled" defaultChecked={enabled} className="size-4 accent-[var(--accent)]" />
          Send a weekly digest (Mondays) with the last 7 days, the change on the week before, and any unusual days
        </label>

        <label className="flex flex-col gap-1 text-sm text-muted">
          Email recipients (up to 10, separated by commas)
          <textarea key={state.recipients} name="recipients" rows={2} defaultValue={state.recipients ?? recipients.join(", ")} className={INPUT} />
          {!emailAvailable && <span className="text-loss">Email is not set up on this server, so these addresses will not receive anything yet.</span>}
        </label>

        <label className="flex flex-col gap-1 text-sm text-muted">
          Slack incoming webhook {hasSlackWebhook && <span className="text-verified">(one is saved; leave blank to keep it)</span>}
          <input name="slackWebhook" type="password" autoComplete="off" placeholder="https://hooks.slack.com/services/…" className={INPUT} />
        </label>
        {hasSlackWebhook && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="removeSlackWebhook" className="size-4 accent-[var(--accent)]" />
            Remove the saved Slack webhook
          </label>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="rounded bg-accent px-3.5 py-1.5 text-sm font-semibold text-paper disabled:opacity-60">
            Save settings
          </button>
          <button
            type="button"
            disabled={testing}
            onClick={() => startTest(async () => setTest(await sendTestDigestAction()))}
            className="rounded border border-rule px-3.5 py-1.5 text-sm font-semibold hover:bg-accent-soft disabled:opacity-60"
          >
            Send a test digest now
          </button>
        </div>
        {state.error && <p role="alert" className="text-loss">{state.error}</p>}
        {state.message && <p role="status" className="text-verified">{state.message}</p>}
      </form>
      {test.error && <p role="alert" className="text-loss">{test.error}</p>}
      {test.message && <p role="status" className="text-verified">{test.message}</p>}
    </div>
  );
}

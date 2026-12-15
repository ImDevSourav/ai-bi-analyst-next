import { segmentNumbers } from "@/modules/agent/guard";

/** Plain answer text, with every figure that matches the data underlined. */
export function VerifiedText({ text, sources }: { text: string; sources: readonly unknown[] }) {
  return (
    <p className="max-w-[68ch] leading-relaxed whitespace-pre-wrap">
      {segmentNumbers(text, sources).map((segment, i) =>
        segment.grounded ? (
          <span key={i} className="figure" title="This figure matches the data">
            {segment.text}
          </span>
        ) : (
          segment.text
        ),
      )}
    </p>
  );
}

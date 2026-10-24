import type { AssumedInput } from "../engine/types";
import { SOURCE_LABEL, type FieldSource } from "../lib/sources";

const TITLE: Record<FieldSource, string> = {
  example: "From the example home",
  you: "Entered by you",
  range: "You picked a range; we calculate with its middle",
  bill: "Read from your energy bill by AI. Please check it",
  photo: "Read from your photo by AI. Please check it",
  chat: "Said or typed in the conversation. Please check it",
};

/** Small tag next to a field: who provided the value, or what the engine assumed for it. */
export function SourceBadge({ source, assumed }: { source?: FieldSource; assumed?: AssumedInput }) {
  if (source) {
    return (
      <span className={`source-badge source-badge-${source}`} title={TITLE[source]}>
        {SOURCE_LABEL[source]}
      </span>
    );
  }
  if (assumed) {
    return (
      <span
        className="source-badge source-badge-assumed"
        title={assumed.kind === "assumed" ? "Not entered: we calculate with this default" : "Not entered: our estimate from the other inputs"}
      >
        {assumed.kind}: {assumed.value}
      </span>
    );
  }
  return null;
}

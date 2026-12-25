import { SceneShell } from "@/components/ceremony/scene/SceneShell";
import { SealPage } from "@/components/live/SealPage";
import { Unavailable } from "@/components/live/Unavailable";
import { UI_COPY } from "@/components/ui/copy";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata(UI_COPY.pageMeta.seal, "/seal");

/**
 * The Real_Seal_Page at `/seal`, the only way to seal a letter. A server
 * component. It reads RP_ID and APP_ORIGIN at request time. When RP_ID is empty
 * it shows the Unavailable state with no seal control.
 *
 * SealPage brings its own frame: the writing screens are pages of the new look,
 * and the older steps sit on the Scene shell. Here only the Unavailable state
 * needs one: the plain shell with no Demo chip, as a Real_Letter is not a demo.
 *
 * This page imports no letter-store module and holds no letter data.
 */
export const dynamic = "force-dynamic";

export default function RealSealPage() {
  const rpId = (process.env.RP_ID ?? "").trim();
  const appOrigin = (process.env.APP_ORIGIN ?? "").trim().replace(/\/+$/, "");

  if (rpId === "") {
    return (
      <SceneShell variant="plain" demo={false} backdrop>
        <Unavailable />
      </SceneShell>
    );
  }
  return <SealPage rpId={rpId} appOrigin={appOrigin} />;
}

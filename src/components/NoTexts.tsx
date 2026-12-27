import { Camera, ClipboardPaste, Clapperboard } from "lucide-react";
import Cactus from "@/components/Cactus";
import { useT } from "@/lib/i18n";

/** Languages whose stories are not ready yet: your own texts are the way. */
export default function NoTexts() {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-5 py-12 text-center">
      <Cactus className="size-32" />
      <p className="flex gap-6 text-accent" aria-hidden><ClipboardPaste className="size-9" /><Camera className="size-9" /><Clapperboard className="size-9" /></p>
      <p className="text-lg font-bold">{t("path.none")}</p>
    </div>
  );
}

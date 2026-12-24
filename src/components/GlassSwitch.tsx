/* ==========================================================
   トグルスイッチ。Liquid Glass 表示のときは、キットの Switch（ガラスのつまみ）を使う。
   ========================================================== */
import { Switch as KitSwitch } from "./liquid-glass/controls/Switch";

export function GlassSwitch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <KitSwitch checked={on} onChange={onChange} label={label} hideLabel size="md" />;
}

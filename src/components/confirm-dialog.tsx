import { AlertTriangle } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>取消</Button>
          <Button variant="danger" onClick={onConfirm} disabled={busy}>
            {busy ? "正在执行…" : "确认删除"}
          </Button>
        </>
      }
    >
      <div className="wl-warning-box">
        <AlertTriangle size={22} />
        <span>该资源将从常规列表和详情中消失，请确认操作对象。</span>
      </div>
    </Dialog>
  );
}

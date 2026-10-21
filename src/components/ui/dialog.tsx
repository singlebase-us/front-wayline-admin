import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  graphPreview?: boolean;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  wide,
  graphPreview,
}: DialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="wl-dialog-overlay" />
        <DialogPrimitive.Content className={`wl-dialog ${wide ? "wl-dialog--wide" : ""} ${graphPreview ? "wl-dialog--graph-preview" : ""}`}>
          <div className="wl-dialog__index">SYS.MODAL / ACTIVE</div>
          <DialogPrimitive.Title className="wl-dialog__title">{title}</DialogPrimitive.Title>
          {description ? (
            <DialogPrimitive.Description className="wl-dialog__description">
              {description}
            </DialogPrimitive.Description>
          ) : null}
          <div className="wl-dialog__body">{children}</div>
          {footer ? <div className="wl-dialog__footer">{footer}</div> : null}
          <DialogPrimitive.Close className="wl-dialog__close" aria-label="关闭">
            <X size={18} />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

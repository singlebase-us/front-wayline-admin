import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva("wl-button", {
  variants: {
    variant: {
      primary: "wl-button--primary",
      secondary: "wl-button--secondary",
      ghost: "wl-button--ghost",
      danger: "wl-button--danger",
    },
    size: { default: "", sm: "wl-button--sm", icon: "wl-button--icon" },
  },
  defaultVariants: { variant: "primary", size: "default" },
});

interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

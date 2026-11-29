import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Text = { text: string; lang?: string };

type TelegramButtonProps = {
  /** The Telegram chat link (site.ts telegramLink(), the one Telegram source). */
  href: string;
  label: Text;
  /** "(opens in a new tab)", read by screen readers only. */
  newTab: Text;
  variant?: "default" | "outline";
  size?: "default" | "lg";
  className?: string;
};

/**
 * "Chat on Telegram": opens our Telegram chat in a new tab. Presentational only (no hooks), so
 * server pages and client forms can both use it; callers pass the translated words.
 */
export function TelegramButton({ href, label, newTab, variant = "outline", size = "lg", className }: TelegramButtonProps) {
  return (
    <Button asChild variant={variant} size={size} className={cn(className)}>
      <a href={href} target="_blank" rel="noopener noreferrer" data-telegram-chat="">
        <Send aria-hidden />
        <span lang={label.lang}>{label.text}</span>{" "}
        <span className="sr-only" lang={newTab.lang}>
          {newTab.text}
        </span>
      </a>
    </Button>
  );
}

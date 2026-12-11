"use client";

import { Check, ChevronDown, CircleAlert, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { maxFor, type Errors, type Values } from "@/components/forms/validation";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import { buildFormLink, type FormLink, type FormMessage } from "@/lib/telegram-message";
import { cn } from "@/lib/utils";

// Order forms (CLAUDE.md sections 11 and 12): they validate, then open our Telegram chat in a new
// tab with the visitor's details typed in (telegram-message.ts); the visitor presses Send there.
// - nothing goes to our server: submit is always prevented; there is no action URL
// - no storage: uncontrolled fields, no localStorage/sessionStorage/cookies, no drafts; the
//   fallback link lives in memory only and goes as soon as a field changes
// - without JavaScript, and until hydration, the submit button is disabled (in the server HTML),
//   so the browser can never submit the form (with its values in the URL) on its own: clicking
//   does nothing, and Enter in a field does nothing either (implicit submission is blocked when
//   the form's default button is disabled)
// - second lock: the CSP has `form-action 'none'` (next.config.ts), so even an enabled native
//   submission would be refused by the browser (window.open is not a form submission)
// e2e: forms.spec.ts "without JavaScript …" for both forms, telegram-form.spec.ts for the message
// Messages: the "forms" section, sent to the browser only where a form is (ScopedMessages).

/** Error key for the whole form: the Telegram link would be too long even without the notes. */
export const FORM_ERROR = "form";

type Status = { kind: "idle" } | { kind: "opened"; href: string };

type LooseT = ((key: string, values?: Record<string, string | number>) => string) & { has: (key: string) => boolean };

/** The "forms" messages, looked up by keys built from field names (fields.<name>.label …). */
export function useFormsT(): LooseT {
  return useTranslations("forms") as unknown as LooseT;
}

/** One field's value as trimmed text (the first, for a field with several values). */
export function textValue(values: Values, name: string): string {
  const v = values[name];
  return (Array.isArray(v) ? (v[0] ?? "") : (v ?? "")).trim();
}

/** The label of a chosen option, from our own option list (never text read from the page). */
export function optionLabel(options: readonly Option[], value: string): string {
  return options.find((o) => o.value === value)?.label ?? "";
}

type FormContext = { formId: string; errors: Errors };
const Ctx = createContext<FormContext>({ formId: "form", errors: {} });

const noopSubscribe = () => () => {};
/** false in the server HTML and during hydration, true once React runs in the browser. */
const useHydrated = () => useSyncExternalStore(noopSubscribe, () => true, () => false);

function readValues(form: HTMLFormElement, multi: readonly string[]): Values {
  const data = new FormData(form);
  const out: Values = {};
  for (const name of new Set(data.keys())) {
    const all = data.getAll(name).filter((v): v is string => typeof v === "string");
    out[name] = multi.includes(name) ? all : (all[0] ?? "");
  }
  for (const name of multi) out[name] ??= [];
  return out;
}

/** The first focusable control for a field name (a checkbox group focuses its first box). */
function controlFor(form: HTMLFormElement, name: string): HTMLElement | null {
  const item = form.elements.namedItem(name);
  if (item instanceof RadioNodeList) return (item[0] as HTMLElement | undefined) ?? null;
  return item instanceof HTMLElement ? item : null;
}

type TelegramFormProps = {
  id: string;
  validate: (values: Values) => Errors;
  /** The visitor's details as message rows (labels and option labels from our own lists). */
  message: (values: Values) => FormMessage;
  /** The Telegram chat link (site.ts, the one source), from the server. */
  telegramHref: string;
  /** Field names that hold several values (checkbox groups). */
  multi?: readonly string[];
  /** Shown under the form, above the submit button (e.g. the minimum order). */
  note?: ReactNode;
  children: ReactNode;
  className?: string;
  "aria-labelledby"?: string;
};

export function TelegramForm({ id, validate, message, telegramHref, multi = [], note, children, className, ...aria }: TelegramFormProps) {
  const t = useFormsT();
  const tA11y = useTranslations("a11y");
  const lang = useFallbackLang();
  const hydrated = useHydrated();
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [fieldOrder, setFieldOrder] = useState<string[]>([]);

  // After a failed submit, move focus to the error summary so it is read out first.
  useEffect(() => {
    if (attempt > 0) summaryRef.current?.focus();
  }, [attempt]);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = formRef.current;
    if (!form) return;
    const values = readValues(form, multi);
    const next = validate(values);
    let link: FormLink | null = null;
    if (Object.keys(next).length === 0) {
      try {
        link = buildFormLink({ chatHref: telegramHref, row: (label, value) => t("telegramMessage.row", { label, value }), ...message(values) });
        if (!link.ok) next[FORM_ERROR] = "errors.tooLongForTelegram";
      } catch {
        // Safety net: anything unexpected while building the link. Open nothing, never log the values.
        link = null;
        next[FORM_ERROR] = "errors.prepareFailed";
      }
    }
    setErrors(next);
    setFieldOrder(Array.from(form.elements, (el) => (el as HTMLInputElement).name).filter(Boolean));
    if (!link?.ok) {
      setStatus({ kind: "idle" });
      setAttempt((n) => n + 1);
      return;
    }
    // Still inside the click, so the browser lets the new tab open. noopener: Telegram's page gets
    // no handle on this one; noreferrer: no Referer header.
    window.open(link.href, "_blank", "noopener,noreferrer");
    setStatus({ kind: "opened", href: link.href });
  };

  // Once a field shows an error, it is checked again as it changes, so the error clears as soon
  // as the value is right. Fields without an error are left alone until the next submit.
  const onChange = (e: FormEvent<HTMLFormElement>) => {
    const name = (e.target as HTMLInputElement).name;
    if (status.kind === "opened") setStatus({ kind: "idle" });
    const form = formRef.current;
    if (!form || !name || !(name in errors)) return;
    const next = validate(readValues(form, multi));
    setErrors((prev) => {
      const copy = { ...prev };
      if (next[name]) copy[name] = next[name];
      else delete copy[name];
      return copy;
    });
  };

  // Error summary in the order the fields appear on the page (read at submit time). The form-wide
  // error comes first and leads to the first field.
  const errorNames = Object.keys(errors).sort((a, b) => fieldOrder.indexOf(a) - fieldOrder.indexOf(b));
  const target = (name: string) => (name === FORM_ERROR ? (fieldOrder[0] ?? name) : name);

  const focusField = (e: MouseEvent<HTMLAnchorElement>, name: string) => {
    e.preventDefault();
    const el = formRef.current ? controlFor(formRef.current, target(name)) : null;
    el?.focus();
    el?.scrollIntoView({ block: "center" });
  };

  return (
    <Ctx.Provider value={{ formId: id, errors }}>
      <form
        ref={formRef}
        id={id}
        method="post"
        noValidate
        onSubmit={onSubmit}
        onChange={onChange}
        className={cn("grid gap-6", className)}
        {...aria}
      >
        {attempt > 0 && errorNames.length > 0 && (
          <div
            ref={summaryRef}
            tabIndex={-1}
            className="rounded-2xl border-2 border-error p-5 focus-visible:outline-offset-4"
          >
            <p className="body flex items-center gap-2 font-semibold" lang={lang("forms.errorSummary")}>
              <CircleAlert aria-hidden className="size-5 shrink-0 text-error" />
              {t("errorSummary", { count: errorNames.length })}
            </p>
            <ul className="mt-3 space-y-1">
              {errorNames.map((name) => (
                <li key={name}>
                  <a
                    href={`#${id}-${target(name)}`}
                    onClick={(e) => focusField(e, name)}
                    className="body-sm inline-flex min-h-11 items-center text-error underline underline-offset-4"
                    lang={lang(`forms.${errors[name]}`)}
                  >
                    {t(errors[name], { max: maxFor(name) })}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {children}

        <div className="flex flex-col items-start gap-3 pt-2">
          {note}
          <p data-telegram-note="" className="body-sm text-muted-foreground" lang={lang("forms.telegramNote")}>
            {t("telegramNote")}
          </p>
          <Button
            type="submit"
            size="lg"
            // Disabled until JavaScript runs: the form can never be submitted natively.
            disabled={!hydrated}
          >
            <Send aria-hidden />
            <span lang={lang("forms.submit")}>{t("submit")}</span>{" "}
            <span className="sr-only" lang={lang("a11y.newTab")}>
              {tA11y("newTab")}
            </span>
          </Button>
          <div role="status" className="body-sm min-h-[1.5em]">
            {status.kind === "opened" && (
              <p className="flex flex-wrap items-center gap-x-2">
                <Check aria-hidden className="size-4 shrink-0" />
                <span lang={lang("forms.opened")}>{t("opened")}</span>
                {/* If a popup blocker stopped the new tab, a real link click is never blocked. */}
                <a
                  href={status.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-telegram-send=""
                  className="inline-flex min-h-11 items-center font-medium text-link underline underline-offset-4"
                >
                  <span lang={lang("forms.openAgain")}>{t("openAgain")}</span>{" "}
                  <span className="sr-only" lang={lang("a11y.newTab")}>
                    {tA11y("newTab")}
                  </span>
                </a>
              </p>
            )}
          </div>
          <p data-form-privacy="" className="body-sm text-muted-foreground" lang={lang("forms.privacy")}>
            {t("privacy")}
          </p>
        </div>
      </form>
    </Ctx.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* Fields                                                              */
/* ------------------------------------------------------------------ */

function useField(name: string, optional: boolean) {
  const { formId, errors } = useContext(Ctx);
  const t = useFormsT();
  const lang = useFallbackLang();
  const id = `${formId}-${name}`;
  const errorKey = errors[name];
  const hasHint = t.has(`fields.${name}.hint`);
  const describedBy = [hasHint && `${id}-hint`, errorKey && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return {
    id,
    name,
    optional,
    invalid: !!errorKey,
    describedBy,
    label: { text: t(`fields.${name}.label`), lang: lang(`forms.fields.${name}.label`) },
    optionalText: { text: t("optional"), lang: lang("forms.optional") },
    hint: hasHint ? { text: t(`fields.${name}.hint`), lang: lang(`forms.fields.${name}.hint`) } : null,
    error: errorKey ? { text: t(errorKey, { max: maxFor(name) }), lang: lang(`forms.${errorKey}`) } : null,
  };
}

type Field = ReturnType<typeof useField>;

function LabelText({ f }: { f: Field }) {
  return (
    <>
      <span lang={f.label.lang}>{f.label.text}</span>
      {f.optional && (
        <span className="font-normal text-muted-foreground" lang={f.optionalText.lang}>
          {" "}
          ({f.optionalText.text})
        </span>
      )}
    </>
  );
}

function HintAndError({ f }: { f: Field }) {
  return (
    <>
      {f.hint && (
        <p id={`${f.id}-hint`} className="body-sm text-muted-foreground" lang={f.hint.lang}>
          {f.hint.text}
        </p>
      )}
      {f.error && (
        <p id={`${f.id}-error`} className="body-sm flex items-start gap-1.5 font-medium text-error" lang={f.error.lang}>
          <CircleAlert aria-hidden className="mt-[0.2em] size-4 shrink-0" />
          {f.error.text}
        </p>
      )}
    </>
  );
}

function Shell({ f, className, children }: { f: Field; className?: string; children: ReactNode }) {
  return (
    <div className={cn("grid content-start gap-2", className)}>
      <label htmlFor={f.id} className="body font-semibold">
        <LabelText f={f} />
      </label>
      <HintAndError f={f} />
      {children}
    </div>
  );
}

/** Shared control style: 48px tall, readable on light surfaces, orange-red border on error. */
const control =
  "body block w-full rounded-xl border-[1.5px] border-input bg-background px-4 text-foreground transition-colors duration-150 aria-[invalid=true]:border-error aria-[invalid=true]:border-2 [@media(hover:hover)]:hover:border-foreground/70";

type TextFieldProps = {
  name: string;
  optional?: boolean;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
  inputMode?: "text" | "email" | "tel";
  maxLength?: number;
  className?: string;
};

export function TextField({ name, optional = false, type = "text", autoComplete, inputMode, maxLength, className }: TextFieldProps) {
  const f = useField(name, optional);
  return (
    <Shell f={f} className={className}>
      <input
        id={f.id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        inputMode={inputMode}
        maxLength={maxLength}
        required={!optional}
        aria-invalid={f.invalid || undefined}
        aria-describedby={f.describedBy}
        spellCheck={type === "text" ? undefined : false}
        className={cn(control, "h-12")}
      />
    </Shell>
  );
}

export function TextAreaField({ name, optional = false, maxLength, className }: { name: string; optional?: boolean; maxLength?: number; className?: string }) {
  const f = useField(name, optional);
  return (
    <Shell f={f} className={className}>
      <textarea
        id={f.id}
        name={name}
        rows={5}
        maxLength={maxLength}
        required={!optional}
        autoComplete="off"
        aria-invalid={f.invalid || undefined}
        aria-describedby={f.describedBy}
        className={cn(control, "min-h-36 resize-y py-3")}
      />
    </Shell>
  );
}

export type Option = { value: string; label: string; lang?: string };
export type OptionGroup = { label: string; lang?: string; options: Option[] };

type SelectFieldProps = {
  name: string;
  optional?: boolean;
  /** The first, empty choice ("Choose one", "No preference"). */
  emptyLabel: { text: string; lang?: string };
  options?: Option[];
  groups?: OptionGroup[];
  /** Plain options listed after the groups (in no group). */
  trailingOptions?: Option[];
  defaultValue?: string;
  className?: string;
};

export function SelectField({ name, optional = false, emptyLabel, options, groups, trailingOptions, defaultValue = "", className }: SelectFieldProps) {
  const f = useField(name, optional);
  const opt = (o: Option) => (
    <option key={o.value} value={o.value} lang={o.lang}>
      {o.label}
    </option>
  );
  return (
    <Shell f={f} className={className}>
      <div className="relative">
        <select
          id={f.id}
          name={name}
          defaultValue={defaultValue}
          required={!optional}
          autoComplete="off"
          aria-invalid={f.invalid || undefined}
          aria-describedby={f.describedBy}
          className={cn(control, "h-12 cursor-pointer appearance-none pe-11")}
        >
          <option value="" lang={emptyLabel.lang}>
            {emptyLabel.text}
          </option>
          {options?.map(opt)}
          {groups?.map((g) => (
            <optgroup key={g.label} label={g.label} lang={g.lang}>
              {g.options.map(opt)}
            </optgroup>
          ))}
          {trailingOptions?.map(opt)}
        </select>
        <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-muted-foreground" />
      </div>
    </Shell>
  );
}

/**
 * One choice from a short list, drawn as chips (native radio buttons: arrow keys move the choice).
 * Each chip is a 44px touch target. Optional fields start with nothing chosen.
 */
export function RadioChips({
  name,
  options,
  optional = true,
  emptyOption,
  className,
}: {
  name: string;
  options: Option[];
  optional?: boolean;
  /** A first, preselected option with an empty value ("No preference"), so an optional choice can be undone. */
  emptyOption?: { label: string; lang?: string };
  className?: string;
}) {
  const f = useField(name, optional);
  const all: Option[] = emptyOption ? [{ value: "", label: emptyOption.label, lang: emptyOption.lang }, ...options] : options;
  return (
    <fieldset className={cn("grid gap-2", className)} aria-describedby={f.describedBy} data-field={name}>
      <legend className="body mb-2 font-semibold">
        <LabelText f={f} />
      </legend>
      <HintAndError f={f} />
      <div className="mt-1 flex flex-wrap gap-2">
        {all.map((o, i) => (
          <label
            key={o.value}
            className="group body-sm inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-input px-4 font-medium transition-colors duration-150 select-none has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring [@media(hover:hover)]:hover:border-foreground/70"
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              id={i === 0 ? f.id : undefined}
              required={!optional}
              defaultChecked={emptyOption ? o.value === "" : undefined}
              className="sr-only"
            />
            <Check aria-hidden className="hidden size-4 group-has-checked:block" />
            <span lang={o.lang}>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A group of checkboxes drawn as chips (multi-select). Each chip is a 44px touch target. */
export function CheckboxChips({ name, options, optional = true, className }: { name: string; options: Option[]; optional?: boolean; className?: string }) {
  const f = useField(name, optional);
  return (
    <fieldset className={cn("grid gap-2", className)} aria-describedby={f.describedBy}>
      <legend className="body mb-2 font-semibold">
        <LabelText f={f} />
      </legend>
      <HintAndError f={f} />
      <div className="mt-1 flex flex-wrap gap-2">
        {options.map((o, i) => (
          <label
            key={o.value}
            className="group body-sm inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-[1.5px] border-input px-4 font-medium transition-colors duration-150 select-none has-checked:border-primary has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-ring [@media(hover:hover)]:hover:border-foreground/70"
          >
            <input type="checkbox" name={name} value={o.value} id={i === 0 ? f.id : undefined} className="sr-only" />
            <Check aria-hidden className="hidden size-4 group-has-checked:block" />
            <span lang={o.lang}>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

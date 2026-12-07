"use client";

import { RadioChips, SelectField, TelegramForm, TextAreaField, TextField, optionLabel, textValue, useFormsT, type Option, type OptionGroup } from "@/components/forms/form-kit";
import { MinimumOrderNote } from "@/components/forms/order-extras";
import { LIMITS, validateContact, type Values } from "@/components/forms/validation";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { FormMessage } from "@/lib/telegram-message";

export type ContactFormProps = {
  enquiryTypes: Option[];
  /** One group per cow part: "Any <part> cut" (value part:<id>) and its cuts (value cut:<id>). */
  interestGroups: OptionGroup[];
  /** Cuts that are not on the map (mince), as plain options after the groups (value cut:<id>). */
  interestOptions: Option[];
  /** Quantity per cut (value: tier id from the data: 10 kg, 20 kg, above 20 kg). */
  quantities: Option[];
  /** The smallest order per cut, in kg (from the data), shown under the form. */
  minimumOrderKg: number;
  /** The Telegram chat link (site.ts requireTelegramLink()). */
  telegramHref: string;
};

/**
 * Order Inquiry form. Validates, then opens our Telegram chat with the details typed in (en or km
 * by page language). The page has no preselection any more (Round D): every order button on the
 * site opens Telegram directly, so nothing links here with ?part= or ?cut=; a query is ignored.
 */
export function ContactForm({ enquiryTypes, interestGroups, interestOptions, quantities, minimumOrderKg, telegramHref }: ContactFormProps) {
  const t = useFormsT();
  const lang = useFallbackLang();
  const interests = [...interestGroups.flatMap((g) => g.options), ...interestOptions];
  const rules = {
    enquiryTypes: enquiryTypes.map((o) => o.value),
    interests: interests.map((o) => o.value),
    quantities: quantities.map((o) => o.value),
  };
  const label = (name: string) => t(`fields.${name}.label`);
  const message = (values: Values): FormMessage => ({
    intro: t("telegramMessage.contactIntro"),
    rows: [
      { label: label("name"), value: textValue(values, "name") },
      { label: label("company"), value: textValue(values, "company") },
      { label: label("phone"), value: textValue(values, "phone") },
      { label: label("email"), value: textValue(values, "email") },
      { label: label("enquiryType"), value: optionLabel(enquiryTypes, textValue(values, "enquiryType")) },
      { label: label("interest"), value: optionLabel(interests, textValue(values, "interest")) },
      { label: label("quantity"), value: optionLabel(quantities, textValue(values, "quantity")) },
    ],
    notes: { label: label("message"), value: textValue(values, "message") },
  });

  return (
    <TelegramForm
      id="contact-form"
      aria-labelledby="contact-form-heading"
      validate={(values) => validateContact(values, rules)}
      message={message}
      telegramHref={telegramHref}
      note={<MinimumOrderNote minimumOrderKg={minimumOrderKg} />}
    >
      <div className="grid gap-6 md:grid-cols-2">
        <TextField name="name" autoComplete="name" maxLength={LIMITS.name} />
        <TextField name="company" optional autoComplete="organization" maxLength={LIMITS.organization} />
        <TextField name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} />
        <TextField name="email" optional type="email" inputMode="email" autoComplete="email" maxLength={LIMITS.email} />
        <SelectField
          name="enquiryType"
          emptyLabel={{ text: t("chooseOne"), lang: lang("forms.chooseOne") }}
          options={enquiryTypes}
          defaultValue=""
        />
        <SelectField
          name="interest"
          optional
          emptyLabel={{ text: t("noPreference"), lang: lang("forms.noPreference") }}
          groups={interestGroups}
          trailingOptions={interestOptions}
          defaultValue=""
        />
      </div>
      <RadioChips name="quantity" options={quantities} emptyOption={{ label: t("noPreference"), lang: lang("forms.noPreference") }} />
      <TextAreaField name="message" maxLength={LIMITS.message} />
    </TelegramForm>
  );
}

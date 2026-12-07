"use client";

import { CheckboxChips, SelectField, TelegramForm, TextAreaField, TextField, optionLabel, textValue, useFormsT, type Option } from "@/components/forms/form-kit";
import { MinimumOrderNote } from "@/components/forms/order-extras";
import { LIMITS, validateBusiness, type Values } from "@/components/forms/validation";
import { useFallbackLang } from "@/i18n/use-fallback-lang";
import type { FormMessage } from "@/lib/telegram-message";

export type BusinessFormProps = {
  businessTypes: Option[];
  /** Weekly volume ranges from the data (value: range id); the first starts at the minimum order. */
  volumes: Option[];
  /** Every cut from getCuts() (value: cut id). */
  cuts: Option[];
  /** The smallest order per cut, in kg (from the data), shown under the form. */
  minimumOrderKg: number;
  /** The Telegram chat link (site.ts requireTelegramLink()). */
  telegramHref: string;
};

/** For Business inquiry form. Validates, then opens our Telegram chat with the details typed in. */
export function BusinessForm({ businessTypes, volumes, cuts, minimumOrderKg, telegramHref }: BusinessFormProps) {
  const t = useFormsT();
  const lang = useFallbackLang();
  const rules = {
    businessTypes: businessTypes.map((o) => o.value),
    volumes: volumes.map((o) => o.value),
    cuts: cuts.map((o) => o.value),
  };
  const chooseOne = { text: t("chooseOne"), lang: lang("forms.chooseOne") };
  const label = (name: string) => t(`fields.${name}.label`);
  const message = (values: Values): FormMessage => {
    const chosen = Array.isArray(values.cuts) ? values.cuts : [];
    return {
      intro: t("telegramMessage.businessIntro"),
      rows: [
        { label: label("businessName"), value: textValue(values, "businessName") },
        { label: label("contactName"), value: textValue(values, "contactName") },
        { label: label("phone"), value: textValue(values, "phone") },
        { label: label("email"), value: textValue(values, "email") },
        { label: label("businessType"), value: optionLabel(businessTypes, textValue(values, "businessType")) },
        { label: label("volume"), value: optionLabel(volumes, textValue(values, "volume")) },
        // In the order of our list, whatever order they were ticked in.
        { label: label("cuts"), value: cuts.filter((c) => chosen.includes(c.value)).map((c) => c.label).join(", ") },
        { label: label("area"), value: textValue(values, "area") },
      ],
      notes: { label: label("message"), value: textValue(values, "message") },
    };
  };

  return (
    <TelegramForm
      id="business-form"
      aria-labelledby="enquiry-heading"
      multi={["cuts"]}
      validate={(values) => validateBusiness(values, rules)}
      message={message}
      telegramHref={telegramHref}
      note={<MinimumOrderNote minimumOrderKg={minimumOrderKg} />}
    >
      <div className="grid gap-6 md:grid-cols-2">
        <TextField name="businessName" autoComplete="organization" maxLength={LIMITS.organization} />
        <TextField name="contactName" autoComplete="name" maxLength={LIMITS.name} />
        <TextField name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} />
        <TextField name="email" optional type="email" inputMode="email" autoComplete="email" maxLength={LIMITS.email} />
        <SelectField name="businessType" emptyLabel={chooseOne} options={businessTypes} />
        <SelectField name="volume" optional emptyLabel={chooseOne} options={volumes} />
      </div>
      <CheckboxChips name="cuts" options={cuts} />
      <TextField name="area" optional autoComplete="address-level2" maxLength={LIMITS.area} />
      <TextAreaField name="message" optional maxLength={LIMITS.message} />
    </TelegramForm>
  );
}

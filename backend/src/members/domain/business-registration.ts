import { z } from "zod";

export const businessRegistration = z.object({
  registrationNumber: z.string().trim().regex(/^(?:[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5})$/)
    .transform((value) => value.replaceAll("-", "")),
  openingDate: z.iso.date(),
  representativeName: z.string().trim().min(1).max(100),
}).strict();

export type BusinessRegistration = z.output<typeof businessRegistration>;

export function readBusinessRegistration(text: string) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const label = /^(?:\d+[.)]\s*)?((?:사\s*업\s*자\s*)?등\s*록\s*번\s*호|개\s*업\s*연\s*월\s*일|대\s*표\s*자(?:\s*성\s*명)?|성\s*명)(?=\s|:|：|$)\s*[:：]?\s*(.*)$/;
  const fields: Partial<BusinessRegistration> = {};
  for (const [index, line] of lines.entries()) {
    const match = label.exec(line);
    if (!match) continue;
    const value = match[2] || lines[index + 1] || "";
    const name = match[1].replace(/\s/g, "");
    if (name.endsWith("등록번호")) {
      const number = /^(\d{3}\s*-?\s*\d{2}\s*-?\s*\d{5})(?!\d)/.exec(value)?.[1];
      if (number) fields.registrationNumber = number.replace(/\D/g, "");
    } else if (name === "개업연월일") {
      const date = /^(\d{4})\s*[년.\/-]\s*(\d{1,2})\s*[월.\/-]\s*(\d{1,2})(?!\d)/.exec(value);
      if (!date) continue;
      const iso = [date[1], date[2].padStart(2, "0"), date[3].padStart(2, "0")].join("-");
      if (z.iso.date().safeParse(iso).success) fields.openingDate = iso;
    } else {
      const person = value.split(/\s+(?:생년월일|법인등록번호)\s*[:：]?/)[0].trim();
      if (person && person.length <= 100 && /^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(person) &&
          !/^(?:발급일|등록번호|개업연월일|사업장 소재지|업태|종목|상호)$/.test(person)) {
        fields.representativeName = person;
      }
    }
  }
  return fields;
}

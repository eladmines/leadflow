import { formatIsraeliPhone, type Business } from '@simplecatch/shared';

/** An introduction that asks permission, not an advert; in the business's language (D-142). */
export function introduction({ name, phone, language }: Business) {
  const number = phone ? formatIsraeliPhone(phone) : null;
  return language === 'en'
    ? `Hello, we're ${name}, a local business. May we send you a few details about what we do?${number ? ` You can reach us at ${number}.` : ''} Thank you.`
    : `שלום, אנחנו ${name}, עסק מהאזור. אפשר לשלוח לכם כמה פרטים על מה שאנחנו עושים?${number ? ` אפשר לחזור אלינו: ${number}.` : ''} תודה.`;
}

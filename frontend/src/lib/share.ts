/** A wa.me link that opens WhatsApp with the text ready to send. */
export function whatsappShareUrl(text: string, number: string = ""): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

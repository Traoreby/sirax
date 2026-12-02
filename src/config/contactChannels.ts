type PhoneChannel = { number: string; approved: boolean };

// Populate only after SIRAX has approved the individual channel, including the WhatsApp account.
const channels: Partial<Record<'phone' | 'whatsapp', PhoneChannel>> = {};

export function approvedContactLinks(config = channels) {
  function approved(channel?: PhoneChannel) {
    return channel?.approved === true && /^\+[1-9]\d{6,14}$/.test(channel.number) ? channel.number : undefined;
  }

  const phone = approved(config.phone);
  const whatsapp = approved(config.whatsapp);
  return {
    phone: phone ? { number: phone, href: 'tel:' + phone } : undefined,
    whatsapp: whatsapp ? { href: 'https://wa.me/' + whatsapp.slice(1) } : undefined
  };
}

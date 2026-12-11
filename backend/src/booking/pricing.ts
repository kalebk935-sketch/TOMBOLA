import { Prisma, PricePack, Promotion } from '@prisma/client';

const D = Prisma.Decimal;
const round = (v: Prisma.Decimal) => v.toDecimalPlaces(2, D.ROUND_HALF_UP);

/**
 * Calcule le montant d'une commande dans UNE devise.
 * Pack choisi → prix du pack, sans cumul de promotion.
 * Sinon → prix unitaire × quantité, avec la promotion active la plus avantageuse.
 */
export function computePrice(unitPrice: Prisma.Decimal, qty: number, pack: PricePack | null, promos: Promotion[]) {
  if (pack) return { subtotal: round(new D(pack.price)), discount: new D(0), total: round(new D(pack.price)), promotionId: null };
  const subtotal = round(new D(unitPrice).mul(qty));
  let best = new D(0);
  let promotionId: string | null = null;
  for (const p of promos) {
    const v = new D(p.value);
    const disc = p.discountType === 'PERCENT'
      ? subtotal.mul(v).div(100)
      : v.lessThan(unitPrice) ? new D(unitPrice).minus(v).mul(qty) : new D(0);
    if (disc.greaterThan(best)) { best = disc; promotionId = p.id; }
  }
  const discount = round(best);
  return { subtotal, discount, total: subtotal.minus(discount), promotionId };
}

import { useState } from 'react';
import { Coffee, Flame, Gift, Sparkles, UtensilsCrossed } from 'lucide-react';
import type { MenuItem } from '../types';

export function VegMark({ isVeg, size = 'sm' }: { isVeg: boolean; size?: 'sm' | 'md' }) {
  const outer = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const inner = size === 'md' ? 'w-2 h-2' : 'w-1.5 h-1.5';
  return (
    <span
      className={`inline-flex items-center justify-center border rounded-[3px] shrink-0 ${outer} ${
        isVeg ? 'border-emerald-700' : 'border-red-700'
      }`}
      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
      aria-label={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
    >
      <span className={`rounded-full ${inner} ${isVeg ? 'bg-emerald-700' : 'bg-red-700'}`} />
    </span>
  );
}

const THEME_CONFIG: Record<
  MenuItem['visualTheme'],
  { bg: string; accent: string; label: string; Icon: typeof UtensilsCrossed }
> = {
  mithai: {
    bg: 'from-amber-50 via-orange-50 to-amber-100/70',
    accent: 'text-amber-700',
    label: 'Fresh Mithai',
    Icon: Sparkles,
  },
  samosa: {
    bg: 'from-orange-50 via-amber-50 to-stone-100',
    accent: 'text-orange-700',
    label: 'Crispy Snack',
    Icon: Flame,
  },
  curry: {
    bg: 'from-red-50/70 via-orange-50 to-stone-100',
    accent: 'text-red-700',
    label: 'Kitchen Special',
    Icon: UtensilsCrossed,
  },
  breakfast: {
    bg: 'from-yellow-50 via-amber-50 to-stone-100',
    accent: 'text-amber-800',
    label: 'Morning Plate',
    Icon: UtensilsCrossed,
  },
  beverage: {
    bg: 'from-amber-50 via-yellow-50 to-orange-50',
    accent: 'text-amber-700',
    label: 'Chilled & Hot',
    Icon: Coffee,
  },
  combo: {
    bg: 'from-orange-50 via-rose-50/60 to-amber-50',
    accent: 'text-orange-700',
    label: 'Value Combo',
    Icon: Gift,
  },
  fastfood: {
    bg: 'from-stone-100 via-orange-50/60 to-amber-50/60',
    accent: 'text-orange-800',
    label: 'Freshly Tossed',
    Icon: Flame,
  },
  dessert: {
    bg: 'from-amber-50 via-rose-50/40 to-orange-100/50',
    accent: 'text-amber-800',
    label: 'Warm Sweet',
    Icon: Sparkles,
  },
};

export function DishVisual({
  item,
  className = 'w-full aspect-[4/3]',
}: {
  item: Pick<MenuItem, 'name' | 'imageUrl' | 'visualTheme' | 'unitLabel' | 'categoryName'>;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const theme = THEME_CONFIG[item.visualTheme] || THEME_CONFIG.curry;
  const Icon = theme.Icon;

  if (item.imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-neutral-100 ${className}`}>
        <img
          src={item.imageUrl}
          alt={item.name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br ${theme.bg} flex flex-col items-center justify-center p-4 text-center ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-white/85 border border-black/5 flex items-center justify-center mb-2.5 shadow-sm">
        <Icon className={`w-5 h-5 ${theme.accent}`} strokeWidth={1.75} />
      </div>
      <span className="text-[11px] font-medium tracking-wide text-neutral-500">
        {item.categoryName}
      </span>
      <span className="mt-0.5 text-sm font-semibold text-neutral-800 line-clamp-2 max-w-[85%]">
        {item.name}
      </span>
    </div>
  );
}

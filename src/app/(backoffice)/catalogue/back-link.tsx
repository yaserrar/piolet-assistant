import { ArrowLeft2 } from 'iconsax-react';
import Link from 'next/link';
import { Icon } from '~/components/icon';

export function BackLink() {
  return (
    <Link
      href="/catalogue"
      className="mb-6 inline-flex h-8 items-center gap-1.5 rounded-lg pr-2 text-sm text-subtle-foreground transition-colors duration-150 ease-out-quint hover:text-foreground"
    >
      <Icon as={ArrowLeft2} variant="Linear" size={16} /> Catalogue et stock
    </Link>
  );
}

import { useMapStore } from '@/store/useMapStore';
import { ThuyVuongAvatar } from '@/components/icons/CaMapIcons';

export function ThuyVuongBar({ compact = false }: { compact?: boolean }) {
  const message = useMapStore((s) => s.message);

  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-[#dadce0] bg-[#f8f9fa] dark:border-[#3c4043] dark:bg-[#292a2d] ${
        compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#e8f0fe] dark:bg-[#1a73e8]/20">
        <ThuyVuongAvatar className="h-7 w-7" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#1967d2] dark:text-[#8ab4f8]">
          Thủy Vương
        </div>
        <p className="mt-0.5 text-[13px] leading-[1.4] text-[#3c4043] dark:text-[#e8eaed]">{message}</p>
      </div>
    </div>
  );
}

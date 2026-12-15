import {
  Anchor,
  CalendarHeart,
  Construction,
  Fish,
  Fuel,
  Landmark,
  Leaf,
  Sparkles,
  Waves,
} from 'lucide-react';
import { useMapStore } from '@/store/useMapStore';

interface ChipDef {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  readonly danger?: boolean;
  readonly icon: React.ReactNode;
  readonly onClick: () => void;
}

export function CategoryChips() {
  const panelMode = useMapStore((s) => s.panelMode);
  const showFloatingMarkets = useMapStore((s) => s.showFloatingMarkets);
  const floodSeason = useMapStore((s) => s.floodSeason);
  const highTide = useMapStore((s) => s.highTide);
  const reportingChot = useMapStore((s) => s.reportingChot);
  const chotsCount = useMapStore((s) => s.chots.length);

  const flyToBachDang3D = useMapStore((s) => s.flyToBachDang3D);
  const openLandmarksPanel = useMapStore((s) => s.openLandmarksPanel);
  const toggleFloatingMarkets = useMapStore((s) => s.toggleFloatingMarkets);
  const openTet = useMapStore((s) => s.openTet);
  const toggleReportingChot = useMapStore((s) => s.toggleReportingChot);
  const toggleHighTide = useMapStore((s) => s.toggleHighTide);
  const toggleFloodSeason = useMapStore((s) => s.toggleFloodSeason);
  const setMessage = useMapStore((s) => s.setMessage);

  const chips: ChipDef[] = [
    {
      id: 'bachdang-3d',
      label: '3D Toàn vùng',
      active: true,
      icon: <Sparkles className="h-3.5 w-3.5" />,
      onClick: flyToBachDang3D,
    },
    {
      id: 'landmarks',
      label: 'Công trình 3D',
      active: panelMode.kind === 'landmarks',
      icon: <Landmark className="h-3.5 w-3.5" />,
      onClick: openLandmarksPanel,
    },
    {
      id: 'markets',
      label: 'Chợ nổi',
      active: showFloatingMarkets,
      icon: <Anchor className="h-3.5 w-3.5" />,
      onClick: toggleFloatingMarkets,
    },
    {
      id: 'tet',
      label: 'Về quê ăn Tết',
      active: panelMode.kind === 'tet',
      icon: <CalendarHeart className="h-3.5 w-3.5" />,
      onClick: openTet,
    },
    {
      id: 'chot',
      label: reportingChot
        ? 'Đang báo chốt: chấm lên sông'
        : chotsCount > 0
          ? `Báo chốt (${chotsCount})`
          : 'Báo chốt',
      active: reportingChot || chotsCount > 0,
      danger: reportingChot,
      icon: <Fish className="h-3.5 w-3.5" />,
      onClick: toggleReportingChot,
    },
    {
      id: 'tide',
      label: highTide ? 'Triều cường: cống đóng' : 'Triều cường',
      active: highTide,
      danger: highTide,
      icon: <Construction className="h-3.5 w-3.5" />,
      onClick: () => toggleHighTide(),
    },
    {
      id: 'flood',
      label: floodSeason ? 'Mùa nước nổi: BẬT' : 'Mùa nước nổi',
      active: floodSeason,
      icon: <Waves className="h-3.5 w-3.5" />,
      onClick: () => toggleFloodSeason(),
    },
    {
      id: 'hyacinth',
      label: 'Lục bình',
      active: false,
      icon: <Leaf className="h-3.5 w-3.5" />,
      onClick: () => setMessage('Lục bình trôi nhanh quá, ta dựng 3D không kịp. Gặp thì né, đi sát bờ.'),
    },
    {
      id: 'gas',
      label: 'Cây xăng',
      active: false,
      icon: <Fuel className="h-3.5 w-3.5" />,
      onClick: () => setMessage('Cá không đổ xăng. Ghe máy thì ghé chợ nổi hỏi bà con.'),
    },
  ];

  return (
    <div className="no-scrollbar flex items-center gap-2 overflow-x-auto py-1 pr-2">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          onClick={chip.onClick}
          className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium shadow-gm-chip transition-colors ${
            chip.danger
              ? 'bg-[#d93025] text-white'
              : chip.active
                ? 'bg-[#e8f0fe] text-[#1967d2] dark:bg-[#1a73e8] dark:text-white'
                : 'bg-white text-[#3c4043] hover:bg-[#f1f3f4] dark:bg-[#292a2d] dark:text-[#e8eaed] dark:hover:bg-[#35363a]'
          }`}
        >
          {chip.icon}
          <span>{chip.label}</span>
        </button>
      ))}
    </div>
  );
}

import { useLocation, useNavigate } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Archive02Icon,
  Brain01Icon,
  ConstellationIcon,
  Home01Icon,
  Notebook01Icon,
  Search01Icon,
  Settings02Icon
} from '@hugeicons/core-free-icons';
import Dock from '../reactbits/Dock';

const ITEMS = [
  { path: '/', label: 'Home', icon: Home01Icon },
  { path: '/archive', label: 'Archive', icon: Archive02Icon },
  { path: '/dots', label: 'Dots', icon: ConstellationIcon },
  { path: '/search', label: 'Search', icon: Search01Icon },
  { path: '/brain', label: 'Ask', icon: Brain01Icon },
  { path: '/notes', label: 'Notes', icon: Notebook01Icon },
  { path: '/settings', label: 'Settings', icon: Settings02Icon }
];

const isActive = (pathname: string, path: string) => {
  if (path === '/') return pathname === '/';
  if (path === '/archive') return pathname === '/archive' || pathname.startsWith('/session/');
  return pathname === path || pathname.startsWith(`${path}/`);
};

export function DockNav() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div className="dock-wrap">
      <Dock
        items={ITEMS.map(item => ({
          icon: <HugeiconsIcon icon={item.icon} size={19} strokeWidth={1.7} />,
          label: item.label,
          active: isActive(location.pathname, item.path),
          onClick: () => navigate(item.path)
        }))}
        baseItemSize={46}
        magnification={64}
        panelHeight={64}
        gap={7}
        distance={170}
        roundness={0.6}
        theme="dark"
        accentColor="#b39dff"
        showLabels
        showIndicators
        showBadges={false}
      />
    </div>
  );
}

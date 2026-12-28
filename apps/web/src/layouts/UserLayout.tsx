import type { ReactNode } from 'react';
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import Stack from '@mui/material/Stack';
import Tooltip from '@mui/material/Tooltip';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import LogoutOutlinedIcon from '@mui/icons-material/LogoutOutlined';
import '../components/pixel/pixel.css';
import { useAuth } from '../context/AuthContext.js';
import { useNavigation } from '../router/Router.js';
import { PageContainer } from '../components/common/index.js';

export interface UserLayoutProps {
  children: ReactNode;
}

const NAV_ITEMS = [
  { label: '首頁', path: '/user' },
  { label: '任務', path: '/user/quests' },
  { label: '獎勵', path: '/user/rewards' },
  { label: '檔案', path: '/user/profile' },
];

export function UserLayout({ children }: UserLayoutProps) {
  const { user, logout } = useAuth();
  const { path, navigate } = useNavigation();

  // Find active navigation value
  const activeNav = NAV_ITEMS.some((item) => item.path === path) ? path : '/user';

  const displayName = user?.adventurerProfile?.displayName || user?.username || '冒險者';

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        bgcolor: 'background.default',
        color: 'text.primary',
      }}
    >
      {/* Top AppBar */}
      <AppBar
        position="sticky"
        elevation={0}
        sx={{
          bgcolor: 'var(--pixel-ink)',
          color: '#fff',
          borderBottom: '3px solid #fff',
          zIndex: (theme) => theme.zIndex.appBar,
        }}
      >
        <Toolbar sx={{ justifyContent: 'space-between', px: { xs: 2, sm: 3 } }}>
          {/* Brand */}
          <Box
            onClick={() => navigate('/user')}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <Typography
              variant="h5"
              sx={{
                fontFamily: 'var(--pixel-font)',
                fontSize: 24,
                fontWeight: 400,
                letterSpacing: 0,
                display: 'flex',
                alignItems: 'center',
                gap: 0.75,
              }}
            >
              <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
                冒險者公會
              </Box>
              <Box component="span" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                公會
              </Box>
            </Typography>
          </Box>

          {/* Desktop Navigation Links (hidden on mobile) */}
          <Stack
            direction="row"
            spacing={1.25}
            sx={{
              display: { xs: 'none', md: 'flex' },
              alignItems: 'center',
            }}
          >
            {NAV_ITEMS.map((item) => {
              const isActive = path === item.path;
              return (
                <Button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  aria-current={isActive ? 'page' : undefined}
                  sx={{
                    color: isActive ? 'var(--pixel-gold)' : 'inherit',
                    fontFamily: 'var(--pixel-font)',
                    fontSize: 24,
                    fontWeight: 400,
                    borderRadius: 0,
                    px: 2,
                    py: 0.5,
                    '&:hover': { color: 'var(--pixel-gold)' },
                  }}
                >
                  {item.label}
                </Button>
              );
            })}
          </Stack>

          {/* User Status & Logout */}
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
            <Box
              onClick={() => navigate('/user/profile')}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1.25,
                cursor: 'pointer',
                p: 0.75,
                '&:hover': { color: 'var(--pixel-gold)' },
              }}
            >
              <Typography
                variant="body1"
                sx={{
                  fontFamily: 'var(--pixel-font)',
                  fontSize: 24,
                  fontWeight: 400,
                  maxWidth: 170,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {displayName}
              </Typography>
            </Box>

            <Tooltip title="登出公會系統">
              <IconButton
                onClick={logout}
                size="medium"
                aria-label="登出"
                sx={{
                  color: 'inherit',
                  '&:hover': { color: 'var(--pixel-gold)' },
                }}
              >
                <LogoutOutlinedIcon fontSize="medium" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Toolbar>
      </AppBar>

      {/* Main Content Area (Mobile padded to avoid bottom navigation) */}
      <Box
        component="main"
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          pb: path === '/user' ? 0 : { xs: 10, md: 4 },
        }}
      >
        {/* The home page paints its own scene from edge to edge */}
        <PageContainer
          maxWidth={path === '/user' ? false : 'md'}
          disableGutters={path === '/user'}
          sx={path === '/user' ? { flex: 1, py: 0 } : undefined}
        >
          {children}
        </PageContainer>
      </Box>

      {/* Mobile Bottom Navigation (Fixed on mobile screen) */}
      <BottomNavigation
        value={activeNav}
        onChange={(_, newValue) => {
          navigate(newValue);
        }}
        showLabels
        sx={{
          display: { xs: 'flex', md: 'none' },
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: (theme) => theme.zIndex.appBar,
          height: 68,
          bgcolor: 'var(--pixel-ink)',
          borderTop: '3px solid #fff',
          '& .MuiBottomNavigationAction-root': {
            minWidth: 0,
            color: '#fff',
            '&.Mui-selected': { color: 'var(--pixel-gold)' },
            '& .MuiBottomNavigationAction-label, & .MuiBottomNavigationAction-label.Mui-selected': {
              fontFamily: 'var(--pixel-font)',
              fontSize: 24,
              fontWeight: 400,
              color: 'inherit',
            },
          },
        }}
      >
        {NAV_ITEMS.map((item) => (
          <BottomNavigationAction
            key={item.path}
            value={item.path}
            label={item.label}
          />
        ))}
      </BottomNavigation>
    </Box>
  );
}

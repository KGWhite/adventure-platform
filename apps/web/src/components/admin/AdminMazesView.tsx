import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ArrowDownwardOutlinedIcon from '@mui/icons-material/ArrowDownwardOutlined';
import ArrowUpwardOutlinedIcon from '@mui/icons-material/ArrowUpwardOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import type { BossInfo } from '../../types/battle.js';
import type { Maze, MazeEvent, MazeMap, MazeMode, MazeSurprise } from '../../types/maze.js';
import { MAZE_EVENTS, SURPRISES } from '../../utils/mazeEvents.js';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '../common/index.js';
import { drawMaze, mazeSize } from '../pixel/mazeArt.js';
import { PixelScene } from '../pixel/PixelScene.js';
import { MAX_PAYOUT, isWholeNumber } from './payout.js';

const COLUMNS = ['迷宮', '走法', '地點', '每人每天有獎勵的次數', '開放', ''];

const MODES: Record<MazeMode, string> = { ON_SITE: '現場據點', SCREEN: '螢幕走位' };

interface MapOption extends MazeMap {
  /** How many places fit besides the king */
  spots: number;
}

// Same limits as the API
const MAX_PLACES = 30;
const MAX_REWARDS_PER_DAY = 100;

interface PlaceForm {
  /** Tells rows apart, also those not saved yet */
  key: string;
  id?: string;
  name: string;
  story: string;
  event: MazeEvent;
  gold: string;
  surprises: MazeSurprise[];
  bossId: string;
}

interface MazeForm {
  name: string;
  story: string;
  enabled: boolean;
  kingLast: boolean;
  rewardsPerDay: string;
  mode: MazeMode;
  mapId: string;
  keepHp: boolean;
  places: PlaceForm[];
}

const ALL_SURPRISES = Object.keys(SURPRISES) as MazeSurprise[];
const hasGold = (event: MazeEvent) => event === 'CHEST' || event === 'SURPRISE';
const hasEnemy = (event: MazeEvent) => event === 'ENEMY' || event === 'KING';

let newRows = 0;
const newPlace = (event: MazeEvent = 'STORY', bossId = ''): PlaceForm => ({
  key: `new-${newRows++}`,
  name: '',
  story: '',
  event,
  gold: '20',
  surprises: ALL_SURPRISES,
  bossId,
});

const toForm = (maze: Maze): MazeForm => ({
  name: maze.name,
  story: maze.story,
  enabled: maze.enabled,
  kingLast: maze.kingLast,
  rewardsPerDay: String(maze.rewardsPerDay),
  mode: maze.mode,
  mapId: maze.mapId ?? '',
  keepHp: maze.keepHp,
  places: maze.places.map(({ id, name, story, event, gold, surprises, boss }) => ({
    key: id,
    id,
    name,
    story,
    event,
    gold: String(gold || 20),
    surprises: surprises.length > 0 ? surprises : ALL_SURPRISES,
    bossId: boss?.id ?? '',
  })),
});

const toBody = (form: MazeForm) => ({
  ...form,
  rewardsPerDay: Number(form.rewardsPerDay),
  mapId: form.mode === 'SCREEN' ? form.mapId : null,
  places: form.places.map(({ id, name, story, event, gold, surprises, bossId }) => ({
    id,
    name,
    story,
    event,
    ...(hasGold(event) && { gold: Number(gold) }),
    ...(event === 'SURPRISE' && { surprises }),
    ...(hasEnemy(event) && { bossId }),
  })),
});

function validate(form: MazeForm, map: MapOption | undefined): string | null {
  if (!form.name.trim()) return '請輸入迷宮名稱';
  if (!isWholeNumber(form.rewardsPerDay, 0, MAX_REWARDS_PER_DAY)) {
    return `每天有獎勵的次數需為 0 到 ${MAX_REWARDS_PER_DAY} 的整數`;
  }
  if (form.places.length === 0) return '至少要有一個地點';
  if (form.places.filter(({ event }) => event === 'KING').length > 1) return '一個迷宮只能有一個王';
  if (map && form.places.filter(({ event }) => event !== 'KING').length > map.spots) {
    return `「${map.name}」除了王以外，最多放 ${map.spots} 個地點`;
  }
  for (const [index, place] of form.places.entries()) {
    const label = place.name.trim() || `第 ${index + 1} 個地點`;
    if (!place.name.trim()) return `請輸入${label}的名稱`;
    if (hasGold(place.event) && !isWholeNumber(place.gold, 1, MAX_PAYOUT)) {
      return `${label}的金幣需為 1 到 ${MAX_PAYOUT} 的整數`;
    }
    if (place.event === 'SURPRISE' && place.surprises.length === 0) {
      return `請至少勾選一個${label}會抽到的內容`;
    }
    if (hasEnemy(place.event) && !place.bossId) return `請選擇${label}的敵人`;
  }
  return null;
}

/** The whole map with the places where adventurers will find them. */
function MapPreview({ map, places }: { map: MapOption; places: PlaceForm[] }) {
  const cells = map.rows.join('');
  let spot = 0;
  const placed = places.map(({ event, bossId }) => ({
    event,
    bossId,
    done: false,
    cell: cells.indexOf(event === 'KING' ? 'K' : String(++spot)),
  }));
  return (
    <Box sx={{ '& canvas': { width: '100%', maxWidth: 672, borderRadius: 1 } }}>
      <PixelScene
        {...mazeSize(map)}
        draw={(g) => drawMaze(g, map, { places: placed.filter(({ cell }) => cell >= 0) })}
      />
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        地點照順序從離入口近的位置開始放，王固定在最裡面的房間。這張圖除了王以外最多放 {map.spots} 個地點。
      </Typography>
    </Box>
  );
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : '儲存失敗');

export interface AdminMazesViewProps {
  apiUrl: string;
  token: string | null;
}

export function AdminMazesView({ apiUrl, token }: AdminMazesViewProps) {
  const mazesUrl = `${apiUrl}/api/v1/admin/mazes`;
  const [mazes, setMazes] = useState<Maze[] | null>(null);
  const [maps, setMaps] = useState<MapOption[]>([]);
  const [bosses, setBosses] = useState<BossInfo[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  // editing: the maze being edited, or null while creating one
  const [editing, setEditing] = useState<Maze | null>(null);
  const [form, setForm] = useState<MazeForm | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [mazesRes, mapsRes, bossesRes] = await Promise.all([
        fetch(mazesUrl, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${mazesUrl}/maps`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${apiUrl}/api/v1/bosses`),
      ]);
      if (!mazesRes.ok) throw new Error(`無法載入迷宮 (HTTP ${mazesRes.status})`);
      if (!mapsRes.ok) throw new Error(`無法載入地圖 (HTTP ${mapsRes.status})`);
      if (!bossesRes.ok) throw new Error(`無法載入敵人 (HTTP ${bossesRes.status})`);
      setMaps(await mapsRes.json());
      setBosses(await bossesRes.json());
      setMazes(await mazesRes.json());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '載入迷宮時發生錯誤');
    }
  }, [apiUrl, mazesUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  const send = async (method: 'POST' | 'PUT' | 'DELETE', path: string, body?: object) => {
    const res = await fetch(`${mazesUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method === 'DELETE' ? '刪除' : '儲存'}失敗 (HTTP ${res.status})`);
    await load();
  };

  const defaultBoss = (event: MazeEvent) =>
    bosses.find(({ id }) => id === (event === 'KING' ? 'dungeon-king' : 'slime'))?.id ?? '';

  const openForm = (maze: Maze | null) => {
    setEditing(maze);
    setFormError(null);
    setForm(
      maze
        ? toForm(maze)
        : {
            name: '',
            story: '',
            enabled: true,
            kingLast: true,
            rewardsPerDay: '1',
            mode: 'ON_SITE',
            mapId: '',
            keepHp: false,
            places: (['STORY', 'CHEST', 'ENEMY', 'KING'] as const).map((event) =>
              newPlace(event, hasEnemy(event) ? defaultBoss(event) : ''),
            ),
          },
    );
  };

  const change = (changes: Partial<MazeForm>) =>
    setForm((current) => current && { ...current, ...changes });
  const changePlace = (key: string, changes: Partial<PlaceForm>) =>
    setForm(
      (current) =>
        current && {
          ...current,
          places: current.places.map((place) => (place.key === key ? { ...place, ...changes } : place)),
        },
    );
  const movePlace = (index: number, step: -1 | 1) =>
    setForm((current) => {
      if (!current) return current;
      const places = [...current.places];
      [places[index], places[index + step]] = [places[index + step], places[index]];
      return { ...current, places };
    });

  const submit = async (action: () => Promise<void>) => {
    setIsSubmitting(true);
    setFormError(null);
    try {
      await action();
      setForm(null);
    } catch (err) {
      setFormError(errorText(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const chosenMap =
    form?.mode === 'SCREEN' ? maps.find(({ id }) => id === form.mapId) : undefined;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const problem = validate(form, chosenMap);
    if (problem) {
      setFormError(problem);
      return;
    }
    submit(() =>
      editing ? send('PUT', `/${editing.id}`, toBody(form)) : send('POST', '', toBody(form)),
    );
  };

  const handleDelete = () => {
    if (!editing) return;
    if (!window.confirm(`刪除「${editing.name}」？大家在這個迷宮的進度也會刪除，已經拿到的獎勵不受影響。`)) return;
    submit(() => send('DELETE', `/${editing.id}`));
  };

  const handleToggle = async (maze: Maze, enabled: boolean) => {
    setSavingId(maze.id);
    setActionError(null);
    try {
      await send('PUT', `/${maze.id}`, toBody({ ...toForm(maze), enabled }));
    } catch (err) {
      setActionError(errorText(err));
    } finally {
      setSavingId(null);
    }
  };

  const numberInput = { htmlInput: { inputMode: 'numeric' as const } };

  const renderPlace = (place: PlaceForm, index: number, count: number) => {
    const label = place.name.trim() || `第 ${index + 1} 個地點`;
    return (
      <Paper key={place.key} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
        <Stack spacing={2}>
          <Stack direction="row" sx={{ alignItems: 'center' }}>
            <Typography sx={{ flex: 1, fontWeight: 700 }}>
              {index + 1}. {MAZE_EVENTS[place.event].icon} {place.name}
            </Typography>
            <IconButton
              aria-label={`把${label}往上移`}
              disabled={index === 0}
              onClick={() => movePlace(index, -1)}
            >
              <ArrowUpwardOutlinedIcon fontSize="small" />
            </IconButton>
            <IconButton
              aria-label={`把${label}往下移`}
              disabled={index === count - 1}
              onClick={() => movePlace(index, 1)}
            >
              <ArrowDownwardOutlinedIcon fontSize="small" />
            </IconButton>
            <IconButton
              aria-label={`移除${label}`}
              onClick={() =>
                change({ places: form!.places.filter(({ key }) => key !== place.key) })
              }
            >
              <DeleteOutlinedIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="地點名稱"
              fullWidth
              value={place.name}
              onChange={(e) => changePlace(place.key, { name: e.target.value })}
              slotProps={{ htmlInput: { maxLength: 40 } }}
            />
            <TextField
              label="事件"
              select
              fullWidth
              value={place.event}
              onChange={(e) => {
                const event = e.target.value as MazeEvent;
                changePlace(place.key, {
                  event,
                  bossId: hasEnemy(event) ? defaultBoss(event) : '',
                  ...(hasGold(event) && { gold: event === 'SURPRISE' ? '15' : '20' }),
                });
              }}
            >
              {Object.entries(MAZE_EVENTS).map(([event, { icon, label: name }]) => (
                <MenuItem key={event} value={event}>
                  {icon} {name}
                </MenuItem>
              ))}
            </TextField>
            {hasGold(place.event) && (
              <TextField
                label="金幣"
                fullWidth
                value={place.gold}
                onChange={(e) => changePlace(place.key, { gold: e.target.value })}
                slotProps={numberInput}
              />
            )}
            {hasEnemy(place.event) && (
              <TextField
                label="敵人"
                select
                fullWidth
                value={place.bossId}
                onChange={(e) => changePlace(place.key, { bossId: e.target.value })}
              >
                {bosses.map((boss) => (
                  <MenuItem key={boss.id} value={boss.id}>
                    {boss.name}（HP {boss.maxHp}）
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
          {place.event === 'SURPRISE' && (
            <Box>
              <Typography variant="body2" color="text.secondary">
                每一趟從勾選的內容裡抽一個，約 30 秒，機會相等；只勾一個就是固定內容。每個人的金幣都一樣，玩得好另外得到勇者祝福，下一個敵人少 20 HP。
              </Typography>
              {ALL_SURPRISES.map((surprise) => (
                <FormControlLabel
                  key={surprise}
                  label={SURPRISES[surprise]}
                  control={
                    <Checkbox
                      checked={place.surprises.includes(surprise)}
                      onChange={(e) =>
                        changePlace(place.key, {
                          surprises: ALL_SURPRISES.filter((option) =>
                            option === surprise ? e.target.checked : place.surprises.includes(option),
                          ),
                        })
                      }
                    />
                  }
                />
              ))}
            </Box>
          )}
          <TextField
            label="抵達時的故事"
            fullWidth
            multiline
            value={place.story}
            onChange={(e) => changePlace(place.key, { story: e.target.value })}
            slotProps={{ htmlInput: { maxLength: 300 } }}
          />
        </Stack>
      </Paper>
    );
  };

  return (
    <Box sx={{ width: '100%' }}>
      <PageHeader
        title="迷宮地城 (Mazes)"
        subtitle="可以在現場布置地點，用手機掃卡代表抵達；也可以在大螢幕上顯示地圖，用手機的方向鍵走。敵人的強度和獎勵請在獎勵設定調整。"
        action={
          <Button
            variant="contained"
            startIcon={<AddOutlinedIcon />}
            onClick={() => openForm(null)}
            disabled={mazes === null}
            sx={{ borderRadius: 2 }}
          >
            新增迷宮
          </Button>
        }
      />

      {actionError && (
        <Alert severity="error" onClose={() => setActionError(null)} sx={{ mb: 2 }}>
          {actionError}
        </Alert>
      )}

      {loadError ? (
        <ErrorState title="迷宮載入失敗" message={loadError} onRetry={load} />
      ) : mazes === null ? (
        <LoadingState message="載入迷宮中..." />
      ) : mazes.length === 0 ? (
        <EmptyState title="尚無迷宮" description="按「新增迷宮」建立第一個迷宮。" />
      ) : (
        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ borderRadius: 3, bgcolor: 'background.paper', borderColor: 'divider', overflowX: 'auto' }}
        >
          <Table sx={{ minWidth: 720 }}>
            <TableHead sx={{ bgcolor: 'rgba(240, 233, 218, 0.6)' }}>
              <TableRow>
                {COLUMNS.map((label) => (
                  <TableCell key={label} sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.95rem' }}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {mazes.map((maze) => (
                <TableRow key={maze.id} hover sx={{ '&:last-child td': { border: 0 } }}>
                  <TableCell sx={{ fontWeight: 700 }}>{maze.name}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{MODES[maze.mode]}</TableCell>
                  <TableCell>
                    {maze.places.map(({ name, event }) => `${MAZE_EVENTS[event].icon} ${name}`).join('　')}
                  </TableCell>
                  <TableCell>{maze.rewardsPerDay}</TableCell>
                  <TableCell>
                    <Switch
                      checked={maze.enabled}
                      disabled={savingId === maze.id}
                      onChange={(e) => handleToggle(maze, e.target.checked)}
                      slotProps={{ input: { 'aria-label': `開放「${maze.name}」` } }}
                    />
                  </TableCell>
                  <TableCell>
                    <Button size="small" aria-label={`編輯「${maze.name}」`} onClick={() => openForm(maze)}>
                      編輯
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={form !== null} onClose={() => setForm(null)} maxWidth="md" fullWidth>
        <form onSubmit={handleSubmit} noValidate>
          <DialogTitle sx={{ fontWeight: 700 }}>{editing ? '編輯迷宮' : '新增迷宮'}</DialogTitle>
          {form && (
            <DialogContent dividers sx={{ maxHeight: '70vh' }}>
              <Stack spacing={2.5} sx={{ mt: 1 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="迷宮名稱"
                    fullWidth
                    required
                    value={form.name}
                    onChange={(e) => change({ name: e.target.value })}
                    slotProps={{ htmlInput: { maxLength: 40 } }}
                  />
                  <TextField
                    label="每人每天有獎勵的次數"
                    fullWidth
                    value={form.rewardsPerDay}
                    onChange={(e) => change({ rewardsPerDay: e.target.value })}
                    slotProps={numberInput}
                    helperText="之後還可以再玩，只是沒有獎勵"
                  />
                </Stack>
                <TextField
                  label="迷宮說明"
                  fullWidth
                  multiline
                  value={form.story}
                  onChange={(e) => change({ story: e.target.value })}
                  slotProps={{ htmlInput: { maxLength: 300 } }}
                />
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                  <TextField
                    label="走法"
                    select
                    fullWidth
                    value={form.mode}
                    onChange={(e) => {
                      const mode = e.target.value as MazeMode;
                      const onScreen = mode === 'SCREEN';
                      change({
                        mode,
                        mapId: form.mapId || (maps[0]?.id ?? ''),
                        keepHp: onScreen,
                        kingLast: !onScreen,
                      });
                    }}
                    helperText={
                      form.mode === 'SCREEN'
                        ? '坐著玩：大螢幕顯示地圖，工作人員在總控台的「迷宮」操作'
                        : '走著玩：場地就是地圖，每個地點一支手機'
                    }
                  >
                    {Object.entries(MODES).map(([mode, name]) => (
                      <MenuItem key={mode} value={mode}>
                        {name}
                      </MenuItem>
                    ))}
                  </TextField>
                  {form.mode === 'SCREEN' && (
                    <TextField
                      label="地圖"
                      select
                      fullWidth
                      value={form.mapId}
                      onChange={(e) => change({ mapId: e.target.value })}
                    >
                      {maps.map(({ id, name, spots }) => (
                        <MenuItem key={id} value={id}>
                          {name}（最多 {spots} 個地點和一個王）
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                </Stack>
                {chosenMap && <MapPreview map={chosenMap} places={form.places} />}
                <FormControlLabel
                  label="HP 帶到下一場戰鬥（打輸才補滿）"
                  control={
                    <Switch
                      checked={form.keepHp}
                      onChange={(e) => change({ keepHp: e.target.checked })}
                    />
                  }
                />
                <FormControlLabel
                  label="其他地點都完成，才能挑戰王"
                  control={
                    <Switch
                      checked={form.kingLast}
                      onChange={(e) => change({ kingLast: e.target.checked })}
                    />
                  }
                />
                {form.places.map((place, index) => renderPlace(place, index, form.places.length))}
                <Button
                  startIcon={<AddOutlinedIcon />}
                  disabled={form.places.length >= MAX_PLACES}
                  onClick={() => change({ places: [...form.places, newPlace()] })}
                >
                  新增地點
                </Button>
              </Stack>
            </DialogContent>
          )}
          {formError && (
            <Alert severity="error" sx={{ borderRadius: 0 }}>
              {formError}
            </Alert>
          )}
          <DialogActions>
            {editing && (
              <Button color="error" onClick={handleDelete} disabled={isSubmitting} sx={{ mr: 'auto' }}>
                刪除迷宮
              </Button>
            )}
            <Button onClick={() => setForm(null)} disabled={isSubmitting}>
              取消
            </Button>
            <Button type="submit" variant="contained" disabled={isSubmitting}>
              {isSubmitting ? '儲存中...' : '儲存'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}

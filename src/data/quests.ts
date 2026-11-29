import type { GameStore } from '../store/slices/types';
import type { Region3DViewState } from '../types/region';

export interface PreUprisingQuestReward {
  gold?: number;
  food?: number;
  wood?: number;
  ironOre?: number;
  morale?: number;
  suspicionDelta?: number;
}

export interface PreUprisingQuest {
  id: string;
  order: number;
  title: string;
  description: string;
  hint: string;
  rewardText: string;
  reward: PreUprisingQuestReward;
  actionType: 'open_3d_base' | 'open_build_palette' | 'open_training' | 'open_generals' | 'none';
  checkCompleted: (state: GameStore, activeRegion3D: Region3DViewState | null) => boolean;
}

function getLamSonBuildings(state: GameStore) {
  const baseCity =
    state.cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
    state.cities.find((c) => c.faction === 'lam_son' && c.hasBase);
  const layout = baseCity ? state.regionLayouts[baseCity.id] : state.regionLayouts.lam_son;
  return (layout?.buildings ?? []).filter((b) => b.status !== 'destroyed');
}

export const PRE_UPRISING_QUESTS: PreUprisingQuest[] = [
  {
    id: 'q1_enter_base',
    order: 1,
    title: 'Bước Vào Bản Doanh 3D',
    description: 'Tiến vào sa bàn 3D căn cứ Lam Sơn để trực tiếp điều hành xây dựng và bố phòng.',
    hint: 'Bấm nút "Vào Căn Cứ 3D" ở thanh dưới hoặc zoom sâu vào Lam Sơn (hoặc nhấn phím B).',
    rewardText: '+40 Vàng · +30 Gỗ',
    reward: { gold: 40, wood: 30 },
    actionType: 'open_3d_base',
    checkCompleted: (state, activeRegion3D) =>
      activeRegion3D?.mode === 'base_build' || (state.campaignStats?.buildingsConstructed ?? 0) >= 1,
  },
  {
    id: 'q2_economy_base',
    order: 2,
    title: 'Lập Doanh Khai Khẩn',
    description: 'Sửa chữa Kho Lương, Kho Bạc, lập Nhà Chính Cấp 1 rồi xây Đồn Điền hoặc Lò Rèn đầu tiên.',
    hint: 'Sửa 2 kho trong Bản Doanh 3D -> nâng Nhà Chính lên Cấp 1 -> mở Xây Dựng để dựng Đồn Điền hoặc Lò Rèn.',
    rewardText: '+180 Lương · +40 Gỗ',
    reward: { food: 180, wood: 40 },
    actionType: 'open_build_palette',
    checkCompleted: (state) => {
      const buildings = getLamSonBuildings(state);
      const mainHall = buildings.find((b) => b.type === 'main_hall');
      const farms = buildings.filter((b) => b.type === 'farm');
      const forges = buildings.filter((b) => b.type === 'forge');
      return (mainHall?.level ?? 0) >= 1 && (farms.length >= 1 || forges.length >= 1);
    },
  },
  {
    id: 'q3_forge_weapons',
    order: 3,
    title: 'Bí Mật Rèn Đúc',
    description: 'Đúc thêm binh khí tại Lò Rèn hoặc thu mua để kho vũ khí đạt tối thiểu 180 đơn vị.',
    hint: 'Chọn Lò Rèn trong Bản Doanh 3D để đúc Kiếm / Cung / Giáo từ Quặng thô và Vàng.',
    rewardText: '+50 Vàng · +20 Quặng thô',
    reward: { gold: 50, ironOre: 20 },
    actionType: 'open_3d_base',
    checkCompleted: (state) => state.resources.weapons >= 180,
  },
  {
    id: 'q4_assign_general',
    order: 4,
    title: 'Trọng Dụng Hiền Tài',
    description: 'Bổ nhiệm ít nhất 1 danh tướng làm Quản Đốc trông coi công trình trong căn cứ.',
    hint: 'Bấm chọn bất kỳ công trình sản xuất/quân sự trong 3D rồi gán một danh tướng vào mục Quản Đốc.',
    rewardText: '+5% Sĩ khí · -5% Nghi ngờ',
    reward: { morale: 5, suspicionDelta: -5 },
    actionType: 'open_3d_base',
    checkCompleted: (state) => getLamSonBuildings(state).some((b) => Boolean(b.supervisorGeneralId)),
  },
  {
    id: 'q5_train_troops',
    order: 5,
    title: 'Chiêu Mộ Nghĩa Binh',
    description: 'Thao luyện tráng đinh thành binh sĩ chính quy để quân số đạt tối thiểu 100 người.',
    hint: 'Bấm "Thao Luyện" ở thanh bên trái hoặc chọn Trại Lính trong Bản Doanh 3D.',
    rewardText: '+220 Lương · +60 Vàng',
    reward: { food: 220, gold: 60 },
    actionType: 'open_training',
    checkCompleted: (state) => state.resources.troops >= 100,
  },
  {
    id: 'q6_scout_district',
    order: 6,
    title: 'Tai Mắt Bốn Phương',
    description: 'Cử trinh sát từ Chòi Canh đi do thám ít nhất 1 huyện lân cận để vén sương mù.',
    hint: 'Bấm vào Chòi Canh trong Bản Doanh 3D và chọn "Phái Trinh Sát".',
    rewardText: '+80 Vàng · +5% Sĩ khí',
    reward: { gold: 80, morale: 5 },
    actionType: 'open_3d_base',
    checkCompleted: (state) => Object.keys(state.scoutedRegionIds ?? {}).length >= 1,
  },
  {
    id: 'q7_fortify_base',
    order: 7,
    title: 'Củng Cố Phòng Tuyến',
    description: 'Nâng cấp ít nhất 1 Chòi Canh lên Cấp 2 hoặc bố trí thêm từ 2 Bẫy Chông trở lên.',
    hint: 'Chọn Chòi Canh để nâng cấp, hoặc mở bảng Xây Dựng đặt thêm Bẫy Chông quanh cổng thành.',
    rewardText: '+60 Gỗ · -8% Nghi ngờ',
    reward: { wood: 60, suspicionDelta: -8 },
    actionType: 'open_build_palette',
    checkCompleted: (state) => {
      const buildings = getLamSonBuildings(state);
      const wtLv2 = buildings.some((b) => b.type === 'watchtower' && b.level >= 2);
      const traps = buildings.filter((b) => b.type === 'spike_trap').length;
      return wtLv2 || traps >= 2;
    },
  },
  {
    id: 'q8_main_hall_4',
    order: 8,
    title: 'Đại Bản Doanh Kiên Cố',
    description: 'Nâng cấp Nhà Chính lên Cấp 4 và tích lũy tối thiểu 300 quân, 3.000 lương, 250 khí giới.',
    hint: 'Chọn Nhà Chính (ở trung tâm căn cứ 3D) để kiểm tra điều kiện và nâng cấp lên Cấp 4.',
    rewardText: '+150 Vàng · +10% Sĩ khí',
    reward: { gold: 150, morale: 10 },
    actionType: 'open_3d_base',
    checkCompleted: (state) => {
      const buildings = getLamSonBuildings(state);
      const hall = buildings.find((b) => b.type === 'main_hall');
      return (
        (hall?.level ?? 1) >= 4 &&
        state.resources.troops >= 300 &&
        state.resources.food >= 3000 &&
        state.resources.weapons >= 250
      );
    },
  },
  {
    id: 'q9_raise_flag',
    order: 9,
    title: 'Phất Cờ Bình Định Vương',
    description: 'Hoàn tất chuẩn bị lực lượng trước năm 1419 và Phất Cờ Khởi Nghĩa để tổng kết chiến tích!',
    hint: 'Chọn Nhà Chính Cấp 4 trong Bản Doanh 3D và nhấn "Phất Cờ Khởi Nghĩa".',
    rewardText: 'Tổng kết xếp hạng S / A / B / C',
    reward: {},
    actionType: 'open_3d_base',
    checkCompleted: (state) => state.uprisingResult !== null,
  },
];

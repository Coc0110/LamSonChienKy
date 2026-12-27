export interface StoryEventChoiceEffect {
  food?: number;
  gold?: number;
  wood?: number;
  ironOre?: number;
  swords?: number;
  bows?: number;
  spears?: number;
  morale?: number;
  suspicion?: number;
  idleLaborers?: number;
  launchInkSkirmish?: {
    enemyTroops: number;
    sourceCityId: string;
    sourceName: string;
  };
}

export interface StoryEventChoice {
  label: string;
  effectSummary: string;
  tone: 'crimson' | 'brown' | 'ink';
  effects: StoryEventChoiceEffect;
  outcomeLog: string;
}

export interface CampaignStoryEvent {
  id: string;
  triggerYear: number;
  triggerMonth: number;
  triggerDay: number;
  dateLabel: string;
  category: 'historical_inspired' | 'folklore' | 'skirmish';
  categoryLabel: string;
  title: string;
  description: string;
  choices: [StoryEventChoice, StoryEventChoice];
}

export const CAMPAIGN_STORY_EVENTS: CampaignStoryEvent[] = [
  {
    id: 'evt_1416_04_luong_giang_famine',
    triggerYear: 1416,
    triggerMonth: 4,
    triggerDay: 12,
    dateLabel: 'Tháng 4/1416',
    category: 'historical_inspired',
    categoryLabel: 'Biến Cố Xứ Thanh',
    title: 'Nạn Đói Lương Giang Sau Đợt Thu Thuế Minh',
    description:
      'Quan lại nhà Minh vừa vét sạch thóc giống vùng Lương Giang. Hơn chục hộ dân đói kém dắt díu nhau tìm lên bìa rừng Lam Sơn cầu cứu Hào trưởng Lê Lợi.',
    choices: [
      {
        label: 'Mở kho phát chẩn, thu nhận tất cả',
        effectSummary: '-120 Lương · +8% Sĩ khí · +12 Tráng đinh · +4 Nghi ngờ',
        tone: 'crimson',
        effects: { food: -120, morale: 8, idleLaborers: 12, suspicion: 4 },
        outcomeLog: 'Mở kho cứu đói Lương Giang: thu nhận 12 tráng đinh mới, sĩ khí nghĩa quân tăng mạnh.',
      },
      {
        label: 'Phát gạo kín đáo ban đêm, giữ bí mật căn cứ',
        effectSummary: '-60 Lương · +4% Sĩ khí · +6 Tráng đinh',
        tone: 'brown',
        effects: { food: -60, morale: 4, idleLaborers: 6 },
        outcomeLog: 'Cứu tế bí mật trong đêm: thu nhận 6 tráng đinh mà không để lộ dấu vết với mật thám Minh.',
      },
    ],
  },
  {
    id: 'evt_1416_07_ming_patrol_skirmish',
    triggerYear: 1416,
    triggerMonth: 7,
    triggerDay: 18,
    dateLabel: 'Tháng 7/1416',
    category: 'skirmish',
    categoryLabel: 'Chạm Trán Vệt Mực',
    title: 'Toán Tuần Tra Giặc Minh Dò La Dọc Sông Chu',
    description:
      'Chòi canh phát hiện một toán tuần tiễu khoảng 180 quân Minh rời đồn tiến sát bìa rừng Lam Sơn dò xét khói lò rèn. Đây là cơ hội sớm để bày trận phục kích vệt mực hoặc án binh né tránh.',
    choices: [
      {
        label: 'Bày Trận Phục Kích (Mở Sa Bàn Vệt Mực 2D)',
        effectSummary: '⚔️ Giao chiến 180 quân Minh trên Sa bàn Vệt mực',
        tone: 'crimson',
        effects: {
          launchInkSkirmish: {
            enemyTroops: 180,
            sourceCityId: 'nong_cong',
            sourceName: 'Đồn Nông Cống',
          },
        },
        outcomeLog: 'Nghĩa quân mở Sa bàn Chiến sự 2D, tổ chức phục kích toán tuần tra 180 quân Minh dọc sông Chu.',
      },
      {
        label: 'Án binh rừng sâu & đút lót tuần đinh',
        effectSummary: '-40 Vàng · -6% Nghi ngờ (Tránh giao chiến)',
        tone: 'ink',
        effects: { gold: -40, suspicion: -6 },
        outcomeLog: 'Cho quân ẩn sâu trong rừng và dùng 40 Vàng che mắt toán tuần tra, giữ kín tung tích bản doanh.',
      },
    ],
  },
  {
    id: 'evt_1416_10_blacksmith_defector',
    triggerYear: 1416,
    triggerMonth: 10,
    triggerDay: 20,
    dateLabel: 'Tháng 10/1416',
    category: 'historical_inspired',
    categoryLabel: 'Hào Kiệt Quy Phụ',
    title: 'Thợ Rèn Trốn Khỏi Xưởng Khí Giới Tây Đô',
    description:
      'Một nhóm thợ rèn lành nghề trốn khỏi xưởng đúc của giặc Minh tại thành Tây Đô, mang theo một xe quặng sắt tốt cùng khuôn rèn đao nỏ tìm đường về Lam Sơn.',
    choices: [
      {
        label: 'Đón vào căn cứ & cấp vốn dựng lò bí mật',
        effectSummary: '-45 Vàng · +25 Quặng · +18 Kiếm · +10 Cung · +5 Nghi ngờ',
        tone: 'crimson',
        effects: { gold: -45, ironOre: 25, swords: 18, bows: 10, suspicion: 5 },
        outcomeLog: 'Thu nạp thợ rèn từ Tây Đô: bổ sung 25 Quặng, 18 Kiếm và 10 Cung vào kho quân nhu.',
      },
      {
        label: 'Thu mua kín lô thép và cho ẩn cư ngoài bản',
        effectSummary: '-30 Vàng · +20 Quặng · +10 Kiếm',
        tone: 'brown',
        effects: { gold: -30, ironOre: 20, swords: 10 },
        outcomeLog: 'Thu mua bí mật 20 Quặng và 10 Kiếm từ nhóm thợ rèn trốn xưởng, giữ trọn bí mật căn cứ.',
      },
    ],
  },
  {
    id: 'evt_1417_02_chi_linh_survey',
    triggerYear: 1417,
    triggerMonth: 2,
    triggerDay: 14,
    dateLabel: 'Tháng 2/1417',
    category: 'historical_inspired',
    categoryLabel: 'Mưu Lược Hậu Cần',
    title: 'Lê Lai Khảo Sát Đường Hiểm Núi Chí Linh',
    description:
      'Tướng quân Lê Lai trở về sau chuyến khảo sát dãy núi Chí Linh, tâu rằng địa thế núi non trùng điệp rất thuận lợi để lập kho lương dự phòng phòng khi giặc Minh vây lớn.',
    choices: [
      {
        label: 'Lập kho dự phòng bí mật trên Chí Linh',
        effectSummary: '-150 Lương · -40 Gỗ · +6% Sĩ khí · -8% Nghi ngờ',
        tone: 'brown',
        effects: { food: -150, wood: -40, morale: 6, suspicion: -8 },
        outcomeLog: 'Phân tán một phần lương thảo lên núi Chí Linh: sĩ khí vững vàng và giảm 8% độ nghi ngờ.',
      },
      {
        label: 'Giữ nguyên nguồn lực tập trung cho Lam Sơn',
        effectSummary: '+40 Vàng tiết kiệm · +3% Sĩ khí',
        tone: 'ink',
        effects: { gold: 40, morale: 3 },
        outcomeLog: 'Tập trung toàn bộ gỗ và lương tại Lam Sơn để đẩy nhanh tốc độ xây dựng doanh trại.',
      },
    ],
  },
  {
    id: 'evt_1417_06_ming_supply_convoy',
    triggerYear: 1417,
    triggerMonth: 6,
    triggerDay: 10,
    dateLabel: 'Tháng 6/1417',
    category: 'skirmish',
    categoryLabel: 'Cắt Lương Vệt Mực',
    title: 'Đoàn Vận Lương Giặc Minh Qua Huyện Khôi',
    description:
      'Thám mã báo tin một đoàn chuyển lương kèm 320 quân hộ tống của nhà Minh sắp rời Tây Đô đi qua dải rừng thưa phía Đông. Tập kích cắt lương sẽ giáng đòn mạnh và rèn luyện thế gọng kìm trước ngày đại khởi nghĩa.',
    choices: [
      {
        label: 'Xuất Quân Cắt Lương (Mở Sa Bàn Vệt Mực 2D)',
        effectSummary: '⚔️ Tập kích đoàn 320 quân Minh & xe lương trên Sa bàn 2D',
        tone: 'crimson',
        effects: {
          launchInkSkirmish: {
            enemyTroops: 320,
            sourceCityId: 'tay_do',
            sourceName: 'Thành Tây Đô',
          },
        },
        outcomeLog: 'Nghĩa quân mở Sa bàn Chiến sự 2D, giăng thế phục kích đánh cắt lương đoàn 320 quân Minh.',
      },
      {
        label: 'Chỉ ghi chép lộ trình vận lương, án binh bất động',
        effectSummary: '+4% Sĩ khí · -4% Nghi ngờ',
        tone: 'ink',
        effects: { morale: 4, suspicion: -4 },
        outcomeLog: 'Thám mã ghi chép cẩn mật lộ trình tiếp tế của giặc Minh mà không gây động tĩnh.',
      },
    ],
  },
  {
    id: 'evt_1417_09_ming_inspection',
    triggerYear: 1417,
    triggerMonth: 9,
    triggerDay: 8,
    dateLabel: 'Tháng 9/1417',
    category: 'historical_inspired',
    categoryLabel: 'Ngoại Giao Ứng Biến',
    title: 'Quan Huyện Nhà Minh Gửi Trát Dò La Tích Trữ',
    description:
      'Tiếng đồn về số tráng đinh tụ họp quanh trang trại Lam Sơn đã lọt tới phủ Thanh Hóa. Viên quan huyện phái sai dịch mang trát yêu cầu kê khai sổ đinh và kho thóc.',
    choices: [
      {
        label: 'Gửi lễ vật vàng bạc làm yên lòng quan Minh',
        effectSummary: '-80 Vàng · -15% Nghi ngờ',
        tone: 'brown',
        effects: { gold: -80, suspicion: -15 },
        outcomeLog: 'Dùng 80 Vàng khéo léo dàn xếp với quan huyện, hạ mạnh 15% độ nghi ngờ của nhà Minh.',
      },
      {
        label: 'Cứng rắn khước từ, giữ trọn khí tiết nghĩa quân',
        effectSummary: '+8% Sĩ khí · +12% Nghi ngờ',
        tone: 'crimson',
        effects: { morale: 8, suspicion: 12 },
        outcomeLog: 'Hào trưởng Lê Lợi thẳng thừng từ chối trát kiểm kê: sĩ khí dâng cao nhưng quân Minh thêm cảnh giác.',
      },
    ],
  },
  {
    id: 'evt_1417_11_thuan_thien_legend',
    triggerYear: 1417,
    triggerMonth: 11,
    triggerDay: 15,
    dateLabel: 'Tháng 11/1417',
    category: 'folklore',
    categoryLabel: 'Giai Thoại Dã Sử',
    title: 'Giai Thoại Gươm Thần Thuận Thiên',
    description:
      'Theo truyền thuyết dân gian xứ Thanh, Lê Thận thả lưới vớt được lưỡi gươm sáng rực khắc hai chữ "Thuận Thiên", tra vừa khít với chuôi gươm nạm ngọc tại Lam Sơn. Ba quân bàn tán xôn xao coi đây là điềm trời trao đại nghĩa.',
    choices: [
      {
        label: 'Lập đàn tế cáo trời đất khích lệ toàn quân',
        effectSummary: '-60 Lương · +14% Sĩ khí · +8 Nghi ngờ',
        tone: 'crimson',
        effects: { food: -60, morale: 14, suspicion: 8 },
        outcomeLog: 'Lập đàn tế cáo theo giai thoại gươm thần: sĩ khí nghĩa quân tăng vọt +14%.',
      },
      {
        label: 'Kín đáo truyền cảm hứng trong hàng ngũ nghĩa sĩ',
        effectSummary: '+9% Sĩ khí · +2 Nghi ngờ',
        tone: 'brown',
        effects: { morale: 9, suspicion: 2 },
        outcomeLog: 'Truyền kín câu chuyện gươm Thuận Thiên trong doanh trại, khích lệ lòng quân mà vẫn giữ bí mật.',
      },
    ],
  },
  {
    id: 'evt_1418_01_eve_of_uprising',
    triggerYear: 1418,
    triggerMonth: 1,
    triggerDay: 12,
    dateLabel: 'Tháng 1/1418',
    category: 'historical_inspired',
    categoryLabel: 'Tiền Đêm Khởi Nghĩa',
    title: 'Đêm Trước Mùa Xuân Mậu Tuất 1418',
    description:
      'Tết Mậu Tuất cận kề, thời cơ chính thức Phất Cờ Khởi Nghĩa đã chín muồi. Các vị tướng Hội Thề Lũng Nhai tề tựu tại Nhà Chính xin lệnh chuẩn bị cho ngày xưng Bình Định Vương xuất chinh.',
    choices: [
      {
        label: 'Khao quân & phát thưởng binh khí trước ngày xuất trận',
        effectSummary: '-60 Vàng · -100 Lương · +12% Sĩ khí · +20 Kiếm',
        tone: 'crimson',
        effects: { gold: -60, food: -100, morale: 12, swords: 20 },
        outcomeLog: 'Khao thưởng tướng sĩ trước thềm năm Mậu Tuất 1418: sĩ khí ngút trời, bổ sung thêm 20 thanh kiếm.',
      },
      {
        label: 'Siết chặt hậu cần, tích thêm lương cho đại chiến',
        effectSummary: '+120 Lương · +5% Sĩ khí',
        tone: 'brown',
        effects: { food: 120, morale: 5 },
        outcomeLog: 'Dân làng quanh vùng quyên góp thêm 120 thạch lương chuẩn bị cho ngày Phất Cờ Khởi Nghĩa.',
      },
    ],
  },
];

export function findCampaignStoryEventById(id: string | null): CampaignStoryEvent | null {
  if (!id) return null;
  return CAMPAIGN_STORY_EVENTS.find((e) => e.id === id) ?? null;
}

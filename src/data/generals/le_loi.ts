import type { General } from '../../types';

/**
 * ============================================================================
 * HỒ SƠ DANH TƯỚNG: LÊ LỢI
 * ============================================================================
 * Bạn có thể tự do chỉnh sửa thông tin vị tướng này tại đây:
 * - stats: Chỉ số khởi đầu (Thống Lĩnh, Võ Nghệ, Mưu Lược)
 * - troops: Binh chủng sở trường ('infantry' | 'cavalry' | 'archer' | 'elephant' | 'navy')
 * - buffName: Tên ngắn gọn của buff (2-3 chữ) hiển thị ở mặt sau thẻ đồng
 * - buffDescription: Chi tiết hiệu ứng buff (hiển thị trong Cuộn Thư khi nháy đúp)
 * - lore: Điển tích và tiểu sử lịch sử
 * ============================================================================
 */
export const le_loi: General = {
  // --- 1. ĐỊNH DANH CƠ BẢN ---
  id: 'le_loi',
  name: 'Lê Lợi',
  hanzi: '黎利',
  portraitUrl: '/generals/le_loi.png?v=4',
  title: 'HÀO TRƯỞNG LAM SƠN',
  epithet: 'Thống Lĩnh Nghĩa Quân Lam Sơn',
  group: 'lung_nhai_1416',
  unlocked: true,
  locationId: 'lam_son',

  // --- 2. BẬC SAO & CHỈ SỐ KHỞI ĐẦU ---
  stars: 5,
  starTier: 'red',
  stats: {
    command: 95,   // Thống Lĩnh (1 - 100)
    martial: 85,   // Võ Nghệ   (1 - 100)
    intellect: 93, // Mưu Lược  (1 - 100)
  },

  // --- 3. BINH CHỦNG & ĐẶC KỸ CHIẾN TRẬN ---
  troops: ["infantry","spearman","cavalry"],
  buffName: 'BÌNH ĐỊNH CHÍ',
  buffDescription: '+30% Sĩ khí toàn quân, +25% Sức mạnh khi đích thân cầm quân',
  specialty: '+30% Sĩ khí toàn quân, +25% Sức mạnh khi đích thân cầm quân',

  // --- 4. THÔNG TIN TIỂU SỬ & CUỘN THƯ LỊCH SỬ ---
  joinYear: 1416,
  joinMonth: 2,
  joinDay: 1,
  lore: 'Hào trưởng đất Lam Sơn, nuôi chí lớn đánh đuổi giặc Minh, cùng 17 nghĩa sĩ (cả thảy 18 anh hùng) lập Hội thề Lũng Nhai đồng sinh cộng tử.',
};

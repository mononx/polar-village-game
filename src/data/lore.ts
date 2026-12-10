import type { CheckpointState } from '../lib/scoring';

export const INITIAL_CHECKPOINTS: CheckpointState[] = [
  {
    id: 1,
    name: '據點 1（煙囪屋 1）',
    location: '本部上層：百萬大道潤昌堂、煲底、圖書館一帶',
    barrier: 1,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 2,
    name: '據點 2（煙囪屋 2）',
    location: '中層咽喉：善衡書院至范克廉樓一帶',
    barrier: 1,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 3,
    name: '據點 3（煙囪屋 3）',
    location: '中層咽喉：伍何曼原樓至何草一帶',
    barrier: 1,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 4,
    name: '據點 4（煙囪屋 4）',
    location: '崇基湖畔：眾志堂至 YIA 一帶',
    barrier: 1,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 5,
    name: '據點 5（煙囪屋 5）',
    location: '崇基下段：利黃瑤璧樓至三兄弟一帶',
    barrier: 1,
    duskAttendance: 0,
    duskMinBid: 0,
  },
];

export const SPECIAL_LOCATIONS = [
  {
    name: '司令台 ＋ 商店「炎公雪具」',
    location: '崇基湖畔：龐萬倫學生中心 202 室',
    note: '僅於日間 30 分鐘營業，黃昏一到即封館；售賣紅、綠、紫三色高階禮物袋。',
  },
  {
    name: '監獄（反省室）＋ 逃生雪橇',
    location: '底層終點：大學站廣場至 Inno 330',
    note: '由馴鹿 #6（獄卒）駐守；Round 4 兼任極地雪橇檢票員。',
  },
];

export const SCHEDULE_PHASES = [
  { id: 'r1-day', round: 'Round 1', label: '日間・查山訪村', minutes: 30, desc: '固定 6 隊（每隊 5 人）探索據點解題、賺薑餅幣與收集線索。' },
  { id: 'r1-dusk', round: 'Round 1', label: '黃昏・暮雪逢魔（暗拍）', minutes: 8, desc: '5 間煙囪屋每屋 4 床位暗拍，最後 1 分鐘截止入場。' },
  { id: 'r1-buf', round: 'Round 1', label: '逃生緩衝（關主變裝）', minutes: 2, desc: '落選者離場躲藏；關主變裝並向司令台匯報最低成交價。' },
  { id: 'r1-night', round: 'Round 1', label: '夜間・溫迪哥巡邏', minutes: 10, desc: '遊蕩者須避開 1x 焦距閃光燈「拍照＋叫名」追捕。' },
  { id: 'r1-dawn', round: 'Round 1', label: '破曉・廣播與異星噩兆', minutes: 3, desc: '公佈各屋成交價與本輪場地效果；據點重新開張。' },
  { id: 'r2-day', round: 'Round 2', label: '日間・自由期探索', minutes: 30, desc: '全面開放自由拆夥、結盟、私下交易與 1–5 人解謎。' },
  { id: 'r2-dusk', round: 'Round 2', label: '黃昏・暮雪逢魔（暗拍）', minutes: 8, desc: '第 2 晚煙囪屋暗拍入住。' },
  { id: 'r2-buf', round: 'Round 2', label: '逃生緩衝', minutes: 2, desc: '2 分鐘轉場緩衝。' },
  { id: 'r2-night', round: 'Round 2', label: '夜間・巡邏追捕', minutes: 10, desc: '第 2 晚夜間追捕。' },
  { id: 'r2-dawn', round: 'Round 2', label: '破曉・第二夜行情與噩兆', minutes: 3, desc: '公佈第 2 晚各煙囪屋成交價與本輪異星噩兆，留意司令台廣播指示。' },
  { id: 'twist', round: '㊙️ 中場反轉', label: '真相揭曉與同步刮卡', minutes: 10, desc: '全場廣播揭露「極地惡童感化村」真相，刮開紅藍身份卡並重組隊伍！' },
  { id: 'r3-day', round: 'Round 3', label: '日間・願力匯聚＋暗箱佔點', minutes: 30, desc: '藍紅陣營正式拔河佔點（各據點 +1 起步）；願力匯聚高資源題解封。' },
  { id: 'r3-dusk', round: 'Round 3', label: '黃昏・最終入住暗拍', minutes: 8, desc: '第 3 晚煙囪屋暗拍。' },
  { id: 'r3-buf', round: 'Round 3', label: '逃生緩衝', minutes: 2, desc: '2 分鐘轉場緩衝。' },
  { id: 'r3-night', round: 'Round 3', label: '夜間・終夜巡邏', minutes: 10, desc: '紅鼻子隊長可亮信物行使夜行、逮捕與特赦！' },
  { id: 'r3-dawn', round: 'Round 3', label: '破曉・結界公佈', minutes: 3, desc: '公佈 5 據點最新結界值，準備終局決戰。' },
  { id: 'r4-final', round: 'Round 4', label: '終局決戰・雪橇逃亡', minutes: 35, desc: '不設黃昏夜間；大學站極地雪橇解封！第 15 分鐘廣播一次結界值。' },
];

export const OMEN_CARDS = [
  { id: 'o1', title: '結界搖動', effect: '本晚各煙囪屋安全床位減少 1 席（改為每屋 3 席），競爭白熱化！' },
  { id: 'o2', title: '極光豐年', effect: '本輪所有據點解謎通關之薑餅幣回報額外 +1 幣／人。' },
  { id: 'o3', title: '暴雪封道', effect: '本輪日間官方捷徑「小橋流水」暫停開放，須改走山道。' },
  { id: 'o4', title: '寒霜減價', effect: '本輪龐萬倫 202「炎公雪具」所有高階禮物袋限時減價 2 幣。' },
  { id: 'o5', title: '馴鹿躁動', effect: '本晚夜間巡邏延長 2 分鐘（改為 12 分鐘），請務必及早尋覓安全屋。' },
  { id: 'o6', title: '聖光庇佑', effect: '本輪破曉期間，所有身處監獄反省室之玩家獲額外線索提示 1 次。' },
];

export const ASYMMETRIC_CONTROL_TABLE = [
  { role: '藍隊：獨狼操作', cost: '3 枚薑餅幣', effect: '+2 格（獨狼加成）', note: '單次上限 2 格；須轉據點或隔 10 分鐘再投' },
  { role: '藍隊：多人聯手', cost: '每 2 枚薑餅幣', effect: '+1 格', note: '鼓勵少數派藍隊分散游擊' },
  { role: '紅鼻子隊長', cost: '2 枚薑餅幣', effect: '+3 格（破上限）', note: '須私下向關主出示發光紅鼻信物' },
  { role: '紅隊：單人操作', cost: '2 幣 或 棄 1 煤炭卡', effect: '-1 格', note: '投幣每幣 1 貼紙；投煤炭無貼紙' },
  { role: '紅隊：多人聯手', cost: '3 枚薑餅幣', effect: '-2 格（聯手加成）', note: '1 分鐘內 ≥2 人合投，按實付領 3 貼紙' },
];

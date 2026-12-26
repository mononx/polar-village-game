import type { CheckpointState } from '../lib/scoring';

export const INITIAL_CHECKPOINTS: CheckpointState[] = [
  {
    id: 1,
    name: '據點 1（煙囪屋 1）',
    location: '本部上層：百萬大道潤昌堂、煲底、圖書館一帶',
    barrier: 0,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 2,
    name: '據點 2（煙囪屋 2）',
    location: '中層咽喉：善衡書院至范克廉樓一帶',
    barrier: 0,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 3,
    name: '據點 3（煙囪屋 3）',
    location: '中層咽喉：伍何曼原樓至何草一帶',
    barrier: 0,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 4,
    name: '據點 4（煙囪屋 4）',
    location: '崇基湖畔：眾志堂至 YIA 一帶',
    barrier: 0,
    duskAttendance: 0,
    duskMinBid: 0,
  },
  {
    id: 5,
    name: '據點 5（煙囪屋 5）',
    location: '崇基下段：利黃瑤璧樓至三兄弟一帶',
    barrier: 0,
    duskAttendance: 0,
    duskMinBid: 0,
  },
];

export const OMEN_CARDS = [
  { id: 'o1', title: '結界搖動', effect: '本晚各煙囪屋安全床位減少 1 席（改為每屋 3 席），競爭白熱化！' },
  { id: 'o2', title: '極光豐年', effect: '本輪所有據點解謎通關之薑餅幣回報額外 +1 幣／人。' },
  { id: 'o3', title: '暴雪封道', effect: '本輪日間官方捷徑「小橋流水」暫停開放，須改走山道。' },
  { id: 'o4', title: '寒霜減價', effect: '本輪龐萬倫 202「炎公雪具」所有高階禮物袋限時減價 2 幣。' },
  { id: 'o5', title: '馴鹿躁動', effect: '本晚夜間巡邏延長 2 分鐘（改為 12 分鐘），請務必及早尋覓安全屋。' },
  { id: 'o6', title: '聖光庇佑', effect: '本輪夜晚結束進入下輪日間時，所有身處監獄反省室之玩家獲額外線索提示 1 次。' },
];

export const ASYMMETRIC_CONTROL_TABLE = [
  {
    role: '大隊伍（3–5 人・純紅）',
    cost: '每 2 枚薑餅幣',
    effect: '-1 格（紅方）',
    note: '單次付費上限 3 格；每付費推 1 格派 2 張統一金色貼紙；同據點冷卻 10 分鐘',
  },
  {
    role: '大隊伍（3–5 人・含藍隊）',
    cost: '每 2 枚薑餅幣',
    effect: '+1 格（全歸藍方）',
    note: '隊伍只要混入 ≥1 名藍隊，該次推動全數反轉歸藍方；單次上限 3 格，每格 2 貼紙',
  },
  {
    role: '小隊伍（1–2 人・純紅／混藍）',
    cost: '每 3 枚薑餅幣',
    effect: '-1 格／+1 格',
    note: '純紅降結界（−）、混藍全歸藍（＋）；單次上限 3 格，每付費推 1 格派 2 張統一金色貼紙',
  },
  {
    role: '藍隊單人（1 人且為藍隊）',
    cost: '每 2 枚薑餅幣',
    effect: '+1 格（藍方）',
    note: '藍隊獨行優惠 2 幣／格；單次上限 3 格，每付費推 1 格派 2 張統一金色貼紙；同據點冷卻 10 分鐘',
  },
];

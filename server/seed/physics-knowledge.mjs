// Standard error cause taxonomy (Knowledge / Method / Habit)
export const STANDARD_ERROR_CAUSES = [
  {
    code: 'concept_blur',
    label: '概念不清',
    category: 'knowledge',
    color: '#dc2626',
    description: '对物理量定义、矢量性、条件适用范围理解模糊或混淆',
    sort_order: 1
  },
  {
    code: 'formula_error',
    label: '公式记错/套错',
    category: 'knowledge',
    color: '#ea580c',
    description: '公式记忆有误，或在非适用条件下盲目套用二级结论',
    sort_order: 2
  },
  {
    code: 'model_missing',
    label: '模型未识别',
    category: 'method',
    color: '#d97706',
    description: '未能将文字/图像情境转化为标准物理模型（如连接体、板块、等效电路等）',
    sort_order: 3
  },
  {
    code: 'reading_miss',
    label: '审题漏条件',
    category: 'method',
    color: '#7c3aed',
    description: '忽略“光滑/缓慢/恰好/不计阻力/竖直面”等隐含关键词或图像坐标轴单位',
    sort_order: 4
  },
  {
    code: 'process_stuck',
    label: '多过程卡壳',
    category: 'method',
    color: '#2563eb',
    description: '受力分析漏力、运动阶段拆分不清、临界状态找不到方程联立点',
    sort_order: 5
  },
  {
    code: 'step_unnorm',
    label: '步骤/作图不规范',
    category: 'habit',
    color: '#0891b2',
    description: '缺少必要受力图/原始公式/文字说明，单位换算遗漏或有效数字错误',
    sort_order: 6
  },
  {
    code: 'calc_mistake',
    label: '计算失误',
    category: 'habit',
    color: '#0d9488',
    description: '物理方程列对但代数运算、正负号、开方或比例换算出错',
    sort_order: 7
  },
  {
    code: 'time_short',
    label: '时间不够/未答',
    category: 'habit',
    color: '#64748b',
    description: '前序题目耗时过长导致压轴题空白或仓促乱选',
    sort_order: 8
  }
];

// Complete 人教版 初中物理 (junior) + 高中物理 (senior) two-level knowledge tree
export const PHYSICS_KNOWLEDGE_TREE = [
  // ================= 初中物理（人教版） =================
  {
    code: 'JH-01', stage: 'junior', book: '八年级上', name: '机械运动与声现象',
    children: [
      { code: 'JH-01-01', name: '长度与时间测量及误差分析' },
      { code: 'JH-01-02', name: '参照物与运动相对性' },
      { code: 'JH-01-03', name: '平均速度与 s-t / v-t 图像' },
      { code: 'JH-01-04', name: '声音的产生传播与三特性（音调/响度/音色）' }
    ]
  },
  {
    code: 'JH-02', stage: 'junior', book: '八年级上', name: '物态变化与热现象基础',
    children: [
      { code: 'JH-02-01', name: '温度计使用与六种物态变化吸放热辨析' },
      { code: 'JH-02-02', name: '晶体熔化与水沸腾图像及实验' }
    ]
  },
  {
    code: 'JH-03', stage: 'junior', book: '八年级上', name: '光现象与透镜成像',
    children: [
      { code: 'JH-03-01', name: '光的直线传播、反射定律与平面镜成像作图' },
      { code: 'JH-03-02', name: '光的折射规律与色散现象' },
      { code: 'JH-03-03', name: '凸透镜成像规律与动态调焦分析' },
      { code: 'JH-03-04', name: '近视眼/远视眼矫正与光学实验探究' }
    ]
  },
  {
    code: 'JH-04', stage: 'junior', book: '八年级上', name: '质量与密度',
    children: [
      { code: 'JH-04-01', name: '天平使用与密度概念及 m-V 图像' },
      { code: 'JH-04-02', name: '特殊法测固/液体密度与空心/混合计算' }
    ]
  },
  {
    code: 'JH-05', stage: 'junior', book: '八年级下', name: '力与运动',
    children: [
      { code: 'JH-05-01', name: '弹力、重力与力的示意图作图' },
      { code: 'JH-05-02', name: '牛顿第一定律与惯性现象解释' },
      { code: 'JH-05-03', name: '二力平衡与相互作用力辨析' },
      { code: 'JH-05-04', name: '滑动摩擦力影响因素与静摩擦受力分析' }
    ]
  },
  {
    code: 'JH-06', stage: 'junior', book: '八年级下', name: '压强与浮力（初中力学核心）',
    children: [
      { code: 'JH-06-01', name: '固体压强切割/叠加极值计算' },
      { code: 'JH-06-02', name: '液体压强公式应用与容器底压力比较' },
      { code: 'JH-06-03', name: '大气压强与流体压强流速关系' },
      { code: 'JH-06-04', name: '阿基米德原理与物体浮沉条件' },
      { code: 'JH-06-05', name: '浮力综合计算（液面变化、密度计、漂浮切割）' }
    ]
  },
  {
    code: 'JH-07', stage: 'junior', book: '八年级下', name: '功、机械能与简单机械',
    children: [
      { code: 'JH-07-01', name: '功和功率的计算与图像分析' },
      { code: 'JH-07-02', name: '动能、势能及机械能转化守恒' },
      { code: 'JH-07-03', name: '杠杆平衡条件、最小动力作图与动态杠杆' },
      { code: 'JH-07-04', name: '滑轮组绕线、受力与机械效率综合计算' }
    ]
  },
  {
    code: 'JH-08', stage: 'junior', book: '九年级全一册', name: '内能与热机',
    children: [
      { code: 'JH-08-01', name: '分子动理论、内能改变方式与温度/热量辨析' },
      { code: 'JH-08-02', name: '比热容实验与 Q=cmΔt 热平衡计算' },
      { code: 'JH-08-03', name: '热机四冲程与热值/热效率综合计算' }
    ]
  },
  {
    code: 'JH-09', stage: 'junior', book: '九年级全一册', name: '电路、电流电压电阻与欧姆定律',
    children: [
      { code: 'JH-09-01', name: '串并联电路识别、画图与故障排查' },
      { code: 'JH-09-02', name: '电压表/电流表测量对象判断与滑动变阻器' },
      { code: 'JH-09-03', name: '欧姆定律基本计算与动态电路分析' },
      { code: 'JH-09-04', name: '伏安法测电阻与特殊法测电阻实验' }
    ]
  },
  {
    code: 'JH-10', stage: 'junior', book: '九年级全一册', name: '电功率与家庭电路（初中电学核心）',
    children: [
      { code: 'JH-10-01', name: '电能表读数与电功/电功率基础计算' },
      { code: 'JH-10-02', name: '多挡位用电器与额定/实际功率比较' },
      { code: 'JH-10-03', name: '动态电路电功率极值与安全取值范围' },
      { code: 'JH-10-04', name: '焦耳定律、电热综合与家庭电路安全用电' }
    ]
  },
  {
    code: 'JH-11', stage: 'junior', book: '九年级全一册', name: '电与磁',
    children: [
      { code: 'JH-11-01', name: '安培定则、电磁铁与电磁继电器控制电路' },
      { code: 'JH-11-02', name: '电动机原理（通电导体在磁场受力）与发电机（电磁感应）辨析' }
    ]
  },

  // ================= 高中物理（人教版） =================
  {
    code: 'SH-01', stage: 'senior', book: '必修一', name: '运动的描述与匀变速直线运动',
    children: [
      { code: 'SH-01-01', name: '质点、位移、速度、加速度概念辨析' },
      { code: 'SH-01-02', name: '匀变速直线运动基本公式与五大推论（中时/中位/逐差）' },
      { code: 'SH-01-03', name: '运动学图像（x-t、v-t、a-t、x/t-t 及非常规图像）' },
      { code: 'SH-01-04', name: '自由落体、竖直上抛与多阶段制动问题' },
      { code: 'SH-01-05', name: '追及相遇问题与临界条件' },
      { code: 'SH-01-06', name: '打点计时器纸带数据处理实验' }
    ]
  },
  {
    code: 'SH-02', stage: 'senior', book: '必修一', name: '相互作用与共点力平衡',
    children: [
      { code: 'SH-02-01', name: '重力、弹力（胡克定律/轻绳轻杆）与摩擦力方向判定' },
      { code: 'SH-02-02', name: '力的合成与正交分解基础' },
      { code: 'SH-02-03', name: '静态平衡与整体法/隔离法（斜面与多物体）' },
      { code: 'SH-02-04', name: '动态平衡四法（解析法/矢量三角形/相似三角形/辅助圆）' },
      { code: 'SH-02-05', name: '探究弹簧弹力与验证平行四边形定则实验' }
    ]
  },
  {
    code: 'SH-03', stage: 'senior', book: '必修一', name: '牛顿运动定律（动力学核心）',
    children: [
      { code: 'SH-03-01', name: '牛顿三定律理解、超重失重与动力学两类基本问题' },
      { code: 'SH-03-02', name: '瞬时加速度（轻绳/轻杆/弹簧突变）' },
      { code: 'SH-03-03', name: '连接体问题与内力分配公式' },
      { code: 'SH-03-04', name: '动力学临界与极值问题（脱离/相对滑动临界）' },
      { code: 'SH-03-05', name: '传送带模型（水平与倾斜传送带）' },
      { code: 'SH-03-06', name: '板块模型（木块-木板多阶段相对滑动）' },
      { code: 'SH-03-07', name: '探究加速度与力、质量关系实验（平衡摩擦力与误差）' }
    ]
  },
  {
    code: 'SH-04', stage: 'senior', book: '必修二', name: '曲线运动、抛体与圆周运动',
    children: [
      { code: 'SH-04-01', name: '运动的合成与分解（小船渡河、绳杆关联速度）' },
      { code: 'SH-04-02', name: '平抛运动规律与斜面/曲面结合平抛' },
      { code: 'SH-04-03', name: '水平面匀速圆周运动（圆锥摆/转盘临界/火车转弯）' },
      { code: 'SH-04-04', name: '竖直面圆周运动（绳/轨道与轻杆/管道最高点临界）' }
    ]
  },
  {
    code: 'SH-05', stage: 'senior', book: '必修二', name: '万有引力与宇宙航行',
    children: [
      { code: 'SH-05-01', name: '开普勒定律与万有引力基本公式（黄金代换）' },
      { code: 'SH-05-02', name: '天体质量密度估算与宇宙速度' },
      { code: 'SH-05-03', name: '卫星运行参量比较、同步卫星与变轨问题' },
      { code: 'SH-05-04', name: '双星/多星系统与卫星追及相遇' }
    ]
  },
  {
    code: 'SH-06', stage: 'senior', book: '必修二', name: '机械能守恒定律与功能关系',
    children: [
      { code: 'SH-06-01', name: '恒力/变力做功与机车启动两类模型' },
      { code: 'SH-06-02', name: '动能定理在单过程与多过程中的应用' },
      { code: 'SH-06-03', name: '机械能守恒定律（单物体与轻绳/轻杆/弹簧系统）' },
      { code: 'SH-06-04', name: '功能关系、摩擦生热（传送带/板块能量）与能量守恒' },
      { code: 'SH-06-05', name: '验证机械能守恒定律实验' }
    ]
  },
  {
    code: 'SH-07', stage: 'senior', book: '选必一', name: '动量与动量守恒定律',
    children: [
      { code: 'SH-07-01', name: '冲量、动量定理与流体微元冲击力模型' },
      { code: 'SH-07-02', name: '动量守恒条件、人船模型与反冲运动' },
      { code: 'SH-07-03', name: '弹性/非弹性碰撞三大原则与碰撞分类讨论' },
      { code: 'SH-07-04', name: '弹簧-滑块、滑块-弧槽与子弹打木块综合（动量+能量）' }
    ]
  },
  {
    code: 'SH-08', stage: 'senior', book: '必修三', name: '静电场',
    children: [
      { code: 'SH-08-01', name: '库仑定律、电场强度叠加与对称性法' },
      { code: 'SH-08-02', name: '电势、电势能、等势面与电场线关系' },
      { code: 'SH-08-03', name: '电场图像（E-x、φ-x、Ep-x）与电容器动态分析' },
      { code: 'SH-08-04', name: '带电粒子在匀强电场中的加速、偏转与等效重力场' }
    ]
  },
  {
    code: 'SH-09', stage: 'senior', book: '必修三', name: '恒定电流与电学实验',
    children: [
      { code: 'SH-09-01', name: '闭合电路欧姆定律、电路动态分析与电源 U-I 图像' },
      { code: 'SH-09-02', name: '非纯电阻电路与电源输出功率极值' },
      { code: 'SH-09-03', name: '电学实验：伏安法内外接、分压限流与器材选择' },
      { code: 'SH-09-04', name: '测电源电动势内阻、多用电表与电表改装' }
    ]
  },
  {
    code: 'SH-10', stage: 'senior', book: '选必二', name: '磁场与带电粒子运动',
    children: [
      { code: 'SH-10-01', name: '磁感应强度叠加与安培力平衡/动力学问题' },
      { code: 'SH-10-02', name: '洛伦兹力与带电粒子在有界匀强磁场中的圆周运动（找圆心/临界放缩圆）' },
      { code: 'SH-10-03', name: '带电粒子在组合场、叠加场与质谱仪/回旋加速器中的运动' }
    ]
  },
  {
    code: 'SH-11', stage: 'senior', book: '选必二', name: '电磁感应与交变电流',
    children: [
      { code: 'SH-11-01', name: '楞次定律与法拉第电磁感应定律（感生与动生电动势）' },
      { code: 'SH-11-02', name: '电磁感应中的电路与图像问题（E-t、i-t、F-t）' },
      { code: 'SH-11-03', name: '单杆/双杆导轨模型（动力学 + 动量定理 + 能量焦耳热）' },
      { code: 'SH-11-04', name: '交流电有效值、理想变压器动态分析与远距离输电' }
    ]
  },
  {
    code: 'SH-12', stage: 'senior', book: '选必一/三', name: '热学、振动波、光学与近代物理',
    children: [
      { code: 'SH-12-01', name: '分子动理论、气体实验定律（液柱/汽缸模型）与热力学定律' },
      { code: 'SH-12-02', name: '简谐运动、单摆与机械波多解/振动波动图像综合' },
      { code: 'SH-12-03', name: '几何光学（折射/全反射光路计算）与双缝干涉' },
      { code: 'SH-12-04', name: '光电效应方程、玻尔氢原子能级与核反应质能方程' }
    ]
  }
];

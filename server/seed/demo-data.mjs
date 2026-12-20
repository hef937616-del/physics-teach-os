import { getDb, withTransaction } from '../db.mjs';
import { importAnalysisPayload } from '../services/analysis-importer.mjs';

export function seedRealisticPhysicsDemo(db = getDb()) {
  const existing = db.prepare('SELECT COUNT(*) AS c FROM students').get().c;
  if (existing > 0) {
    return { skipped: true, reason: `Database already has ${existing} students. Use --force to reset demo.` };
  }

  // 1. Create a 6-student Senior High School Physics Small Class
  const classRes = db.prepare(`
    INSERT INTO classes (name, stage, grade, mode, capacity, schedule_note, description)
    VALUES ('高一物理周末A班（6人）', 'senior', '高一', 'small_class', 6, '每周六 14:00-16:00', '聚焦人教版必修一受力平衡与牛顿运动定律动力学核心模型，兼顾校内月考抢分与压轴题突破。')
  `).run();
  const seniorClassId = Number(classRes.lastInsertRowid);

  const seniorStudents = [
    { name: '陈思远', school: '市实验中学', target: 90, level: '冲刺拔高', traits: '思维敏捷但计算跳步，容易在临界条件和符号处丢分' },
    { name: '周雨桐', school: '市一中', target: 85, level: '中等提分', traits: '笔记工整、基础概念牢，遇到连接体与传送带多阶段模型容易卡壳' },
    { name: '李浩然', school: '市实验中学', target: 80, level: '中等提分', traits: '审题偏快常漏“光滑/轻绳/恰好”条件，受力分析偶有漏力' },
    { name: '赵梓涵', school: '育才高中', target: 78, level: '中等提分', traits: '公式记忆较熟，但对板块相对滑动加速度方向判断不清晰' },
    { name: '孙铭泽', school: '市二中', target: 72, level: '夯实基础', traits: '运动学图像和正交分解基础偏弱，需强化一步一图规范书写' },
    { name: '吴嘉怡', school: '市一中', target: 88, level: '冲刺拔高', traits: '常规题极稳，压轴多过程综合与动力学图像斜率/截距解读待拔高' }
  ];

  const insStu = db.prepare(`
    INSERT INTO students (name, stage, grade, mode, class_id, school, target_score, full_score, current_level, learning_traits)
    VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, ?)
  `);

  const seniorIds = {};
  for (const s of seniorStudents) {
    const r = insStu.run(s.name, 'senior', '高一', 'small_class', seniorClassId, s.school, s.target, s.level, s.traits);
    seniorIds[s.name] = Number(r.lastInsertRowid);
  }

  // 2. Create a 1v1 Junior High School Physics Student
  const jStuRes = insStu.run(
    '林子轩', 'junior', '初三', 'one_on_one', null, '育才初中', 92, '中等提分',
    '对电路识图较有兴趣，但动态电路极值范围与浮力液面变化综合题容易混淆条件'
  );
  const juniorStudentId = Number(jStuRes.lastInsertRowid);

  // 3. Create 2 consecutive exams for the 6-student class (to show score trends!)
  const exam1Res = db.prepare(`
    INSERT INTO exams (title, stage, exam_type, exam_date, full_score, class_id, notes)
    VALUES ('高一11月相互作用与平衡周测', 'senior', '周测', '2026-11-22', 100, ?, '必修一前两章阶段诊断')
  `).run(seniorClassId);
  const exam1Id = Number(exam1Res.lastInsertRowid);

  importAnalysisPayload(db, {
    exam_id: exam1Id,
    exam_questions: [
      { q_no: '1', q_type: '单选题', full_score: 10, knowledge_code: 'SH-01-03', topic_label: 'v-t图像位移与加速度', difficulty: '基础' },
      { q_no: '2', q_type: '单选题', full_score: 10, knowledge_code: 'SH-01-05', topic_label: '追及相遇共速临界', difficulty: '中档' },
      { q_no: '3', q_type: '单选题', full_score: 10, knowledge_code: 'SH-02-01', topic_label: '静摩擦力方向与突变', difficulty: '中档' },
      { q_no: '4', q_type: '多选题', full_score: 15, knowledge_code: 'SH-02-03', topic_label: '斜面多物体整体隔离', difficulty: '中档' },
      { q_no: '5', q_type: '实验题', full_score: 15, knowledge_code: 'SH-02-05', topic_label: '探究弹簧弹力胡克定律', difficulty: '基础' },
      { q_no: '6', q_type: '计算题', full_score: 20, knowledge_code: 'SH-02-04', topic_label: '动态平衡矢量三角形与辅助圆', difficulty: '压轴' },
      { q_no: '7', q_type: '计算题', full_score: 20, knowledge_code: 'SH-01-04', topic_label: '多阶段匀减速刹车距离', difficulty: '中档' }
    ],
    submissions: [
      {
        student_id: seniorIds['陈思远'], total_score: 82,
        ai_summary: '基础与图像题稳定，动态平衡和追及临界各丢一处细节。',
        strengths: ['v-t图像与实验题满分'], weaknesses: ['动态平衡辅助圆分析略急'],
        records: [
          { q_no: '1', earned_score: 10 }, { q_no: '2', earned_score: 10 }, { q_no: '3', earned_score: 10 },
          { q_no: '4', earned_score: 10, error_cause_code: 'reading_miss', diagnosis: '多选漏选一个边界条件选项', mastery_status: 'mastered' },
          { q_no: '5', earned_score: 15 },
          { q_no: '6', earned_score: 12, error_cause_code: 'calc_mistake', diagnosis: '矢量三角形极值角列式正确，但三角函数代入失误', mastery_status: 'taught' },
          { q_no: '7', earned_score: 15, error_cause_code: 'step_unnorm', diagnosis: '未验证刹车停止时间直接代位移公式', mastery_status: 'mastered' }
        ]
      },
      {
        student_id: seniorIds['周雨桐'], total_score: 74,
        ai_summary: '基础概念清晰，整体法隔离法与动态平衡需要集中强化。',
        strengths: ['作图规范、实验数据处理严谨'], weaknesses: ['动态平衡矢量三角形画法不熟'],
        records: [
          { q_no: '1', earned_score: 10 }, { q_no: '2', earned_score: 10 },
          { q_no: '3', earned_score: 10 },
          { q_no: '4', earned_score: 8, error_cause_code: 'model_missing', diagnosis: '未先用整体法求地面对斜面摩擦力', mastery_status: 'taught' },
          { q_no: '5', earned_score: 15 },
          { q_no: '6', earned_score: 6, error_cause_code: 'model_missing', diagnosis: '硬用正交分解未切换矢量三角形导致算不出极值', mastery_status: 'retest_needed' },
          { q_no: '7', earned_score: 15, error_cause_code: 'calc_mistake', diagnosis: '第二段位移计算出错', mastery_status: 'mastered' }
        ]
      },
      {
        student_id: seniorIds['李浩然'], total_score: 69,
        records: [
          { q_no: '1', earned_score: 10 }, { q_no: '2', earned_score: 0, error_cause_code: 'reading_miss', diagnosis: '漏看两车初始间距条件', mastery_status: 'taught' },
          { q_no: '3', earned_score: 10 }, { q_no: '4', earned_score: 8, error_cause_code: 'process_stuck', diagnosis: '隔离物块时漏画斜面摩擦力', mastery_status: 'taught' },
          { q_no: '5', earned_score: 15 }, { q_no: '6', earned_score: 10, error_cause_code: 'model_missing', diagnosis: '动态平衡定方向与变方向两力分辨不清', mastery_status: 'retest_needed' },
          { q_no: '7', earned_score: 16, error_cause_code: 'step_unnorm', diagnosis: '公式正确但单位未换算成 m/s', mastery_status: 'mastered' }
        ]
      },
      {
        student_id: seniorIds['赵梓涵'], total_score: 66,
        records: [
          { q_no: '1', earned_score: 10 }, { q_no: '2', earned_score: 0, error_cause_code: 'concept_blur', diagnosis: '误以为两车速度相等时位移相等', mastery_status: 'taught' },
          { q_no: '3', earned_score: 0, error_cause_code: 'concept_blur', diagnosis: '静摩擦力方向与运动方向混为一谈', mastery_status: 'taught' },
          { q_no: '4', earned_score: 10, error_cause_code: 'reading_miss', diagnosis: '多选漏选' },
          { q_no: '5', earned_score: 15 }, { q_no: '6', earned_score: 11, error_cause_code: 'model_missing', diagnosis: '不会构建相似三角形' },
          { q_no: '7', earned_score: 20 }
        ]
      },
      {
        student_id: seniorIds['孙铭泽'], total_score: 58,
        records: [
          { q_no: '1', earned_score: 0, error_cause_code: 'concept_blur', diagnosis: '把 v-t 图斜率当位移' },
          { q_no: '2', earned_score: 0, error_cause_code: 'model_missing', diagnosis: '追及临界条件不会列方程' },
          { q_no: '3', earned_score: 10 }, { q_no: '4', earned_score: 5, error_cause_code: 'process_stuck', diagnosis: '正交分解 sin/cos 弄反' },
          { q_no: '5', earned_score: 15 }, { q_no: '6', earned_score: 8, error_cause_code: 'time_short', diagnosis: '来不及完整推演' },
          { q_no: '7', earned_score: 20 }
        ]
      },
      {
        student_id: seniorIds['吴嘉怡'], total_score: 86,
        records: [
          { q_no: '1', earned_score: 10 }, { q_no: '2', earned_score: 10 }, { q_no: '3', earned_score: 10 },
          { q_no: '4', earned_score: 15 }, { q_no: '5', earned_score: 15 },
          { q_no: '6', earned_score: 10, error_cause_code: 'model_missing', diagnosis: '动态平衡辅助圆圆心角判断出错', mastery_status: 'retest_needed' },
          { q_no: '7', earned_score: 16, error_cause_code: 'calc_mistake', diagnosis: '最后一步四舍五入错误', mastery_status: 'mastered' }
        ]
      }
    ]
  });

  // 4. Create the latest major 6-student exam (Dec Monthly Exam on Newton's Laws!)
  const exam2Res = db.prepare(`
    INSERT INTO exams (title, stage, exam_type, exam_date, full_score, class_id, notes)
    VALUES ('高一12月牛顿运动定律月考', 'senior', '月考', '2026-12-18', 100, ?, '重点考查瞬时加速度、连接体、临界问题、倾斜传送带与板块模型')
  `).run(seniorClassId);
  const exam2Id = Number(exam2Res.lastInsertRowid);

  // Create a completed Antigravity analysis job record to demonstrate the full workflow
  db.prepare(`
    INSERT INTO analysis_jobs (job_code, job_type, exam_id, class_id, status, prompt_note, result_summary, completed_at)
    VALUES ('JOB-20261218-001', 'exam_analysis', ?, ?, 'completed', '重点拆解6人共性失分与分层备课方案', '已完成6份答卷逐题诊断：全班共性翻车点集中在 Q5(连接体临界)、Q8(倾斜传送带) 与 Q9(板块多阶段)', datetime('now', 'localtime'))
  `).run(exam2Id, seniorClassId);

  importAnalysisPayload(db, {
    exam_id: exam2Id,
    exam_questions: [
      { q_no: '1', q_type: '单选题', full_score: 6, knowledge_code: 'SH-03-01', topic_label: '超重失重与惯性判断', difficulty: '基础', standard_answer: 'B' },
      { q_no: '2', q_type: '单选题', full_score: 6, knowledge_code: 'SH-03-02', topic_label: '剪断轻绳瞬间弹簧加速度突变', difficulty: '中档', standard_answer: 'C' },
      { q_no: '3', q_type: '单选题', full_score: 6, knowledge_code: 'SH-02-04', topic_label: '动态平衡复习迁移题', difficulty: '中档', standard_answer: 'A' },
      { q_no: '4', q_type: '多选题', full_score: 8, knowledge_code: 'SH-03-03', topic_label: '斜面连接体内力分配与外力无关性', difficulty: '中档', standard_answer: 'BD' },
      { q_no: '5', q_type: '多选题', full_score: 8, knowledge_code: 'SH-03-04', topic_label: '叠放物块相对滑动临界加速度', difficulty: '压轴', standard_answer: 'AC' },
      { q_no: '6', q_type: '实验题', full_score: 14, knowledge_code: 'SH-03-07', topic_label: '探究 a-F 图像截距与弯曲误差分析', difficulty: '中档' },
      { q_no: '7', q_type: '计算题', full_score: 14, knowledge_code: 'SH-03-01', topic_label: '动力学两类基本问题（斜面滑块往返）', difficulty: '中档' },
      { q_no: '8', q_type: '计算题', full_score: 18, knowledge_code: 'SH-03-05', topic_label: '倾斜传送带共速前后摩擦力方向突变', difficulty: '压轴' },
      { q_no: '9', q_type: '计算题', full_score: 20, knowledge_code: 'SH-03-06', topic_label: '粗糙地面木块-木板多阶段相对滑动', difficulty: '压轴' }
    ],
    submissions: [
      {
        student_id: seniorIds['陈思远'], total_score: 87,
        ai_summary: '较上次月考提升 5 分！常规动力学与连接体掌握扎实，主要失分集中在倾斜传送带共速后是否继续加速的临界判据及板块计算跳步。',
        strengths: ['瞬时突变与连接体内力公式应用熟练', '实验题误差分析拿到满分 14/14'],
        weaknesses: ['倾斜传送带 $\\mu$ 与 $\\tan\\theta$ 临界判据漏判', '板块最后阶段相对位移代数化简跳步出错'],
        next_focus: '强攻倾斜传送带临界判据 + 板块图像法校验',
        records: [
          { q_no: '1', earned_score: 6 }, { q_no: '2', earned_score: 6 }, { q_no: '3', earned_score: 6 },
          { q_no: '4', earned_score: 8 },
          { q_no: '5', earned_score: 4, error_cause_code: 'reading_miss', diagnosis: '漏选临界恰好滑动时的拉力上限', mastery_status: 'pending' },
          { q_no: '6', earned_score: 14 }, { q_no: '7', earned_score: 14 },
          { q_no: '8', earned_score: 13, error_cause_code: 'process_stuck', diagnosis: '未比较 $\\mu$ 与 $\\tan\\theta$，误判共速后一起匀速', mastery_status: 'pending' },
          { q_no: '9', earned_score: 16, error_cause_code: 'calc_mistake', diagnosis: '共速后整体减速度算错负号，导致总位移偏差', mastery_status: 'pending' }
        ],
        feedback: {
          title: '高一12月牛顿定律月考 · 学情诊断反馈',
          highlights: ['本次考取 87 分，较上月提升 5 分，稳居小班前列', '实验题（a-F 图像误差分析）与连接体内力分配全对，逻辑非常清晰'],
          issues: [
            { topic: '倾斜传送带共速后动力学突变', cause: '多过程卡壳', detail: '第 8 题在物块与传送带共速瞬间，未比较 $\\mu$ 与 $\\tan\\theta$ 的大小关系，误以为一定匀速下滑。' },
            { topic: '板块模型多阶段位移计算', cause: '计算失误', detail: '第 9 题受力模型完全正确，但代数化简跳步导致最终相对位移丢 4 分。' }
          ],
          next_plan: [
            '第 1 讲：全班共性痛点——叠放临界加速度与倾斜传送带“三步判据法”',
            '第 2 讲：板块模型 v-t 图像面积求相对位移（同步训练草稿分区防跳步）'
          ],
          homework_tasks: [
            '用红笔重做第 8、9 题，强制写出共速瞬间 $\\mu$ 与 $\\tan\\theta$ 对比不等式',
            '完成本周末传送带 2 道压轴变式，草稿纸分栏演算'
          ]
        }
      },
      {
        student_id: seniorIds['周雨桐'], total_score: 80,
        ai_summary: '较上次提升 6 分！基础与动态平衡复习题已完全稳住，本次失分高度集中在 Q5 临界加速度、Q8 传送带第二阶段及 Q9 板块受力隔离。',
        strengths: ['动态平衡复习题满分，上次薄弱点已见明显起色', '斜面滑块往返计算步骤规范拿满 14 分'],
        weaknesses: ['叠放物块临界加速度未用“反向隔离法”', '传送带与板块多过程受力拆分耗时过长'],
        next_focus: '固化叠放临界“先隔离无外力物块”口诀 + 传送带分阶段模板',
        records: [
          { q_no: '1', earned_score: 6 }, { q_no: '2', earned_score: 6 }, { q_no: '3', earned_score: 6 },
          { q_no: '4', earned_score: 8 },
          { q_no: '5', earned_score: 0, error_cause_code: 'model_missing', diagnosis: '不知道先隔离不受外力的上物块求最大共同加速度 $a_m=\\mu g$', mastery_status: 'pending' },
          { q_no: '6', earned_score: 14 }, { q_no: '7', earned_score: 14 },
          { q_no: '8', earned_score: 12, error_cause_code: 'process_stuck', diagnosis: '共速前加速度算对，共速后摩擦力方向仍画沿斜面向下', mastery_status: 'pending' },
          { q_no: '9', earned_score: 14, error_cause_code: 'process_stuck', diagnosis: '木板受地面的滑动摩擦力漏算上物块压力 $m_1 g$', mastery_status: 'pending' }
        ],
        feedback: {
          title: '高一12月牛顿定律月考 · 学情诊断反馈',
          highlights: ['本次考取 80 分，较上月稳步提升 6 分，基础与实验题全部拿满', '上次薄弱的动态平衡复习题本次一举做对，证明复盘很有效'],
          issues: [
            { topic: '叠放物块相对滑动临界条件', cause: '模型未识别', detail: '第 5 题未建立“先隔离无外力物块求临界加速度”的固定切入点，丢失 8 分。' },
            { topic: '倾斜传送带 & 板块多过程受力', cause: '多过程卡壳', detail: '第 8、9 题前段都能拿分，但在共速转折点和地面压力叠加处各漏一处受力。' }
          ],
          next_plan: [
            '第 1 讲：彻底打通叠放物块临界三步法 + 倾斜传送带摩擦力突变判定',
            '第 2 讲：板块模型“双物体隔离受力清单”专项过关'
          ],
          homework_tasks: [
            '整理第 5、8、9 题共速转折点受力对比图',
            '完成老师配发的 3 道基础-中档板块受力专项题'
          ]
        }
      },
      {
        student_id: seniorIds['李浩然'], total_score: 73,
        ai_summary: '审题偏快的老毛病在实验题和连接体中再次出现，同时传送带与板块模型需紧跟小班共性专题突破。',
        strengths: ['瞬时突变题与斜面滑块常规计算拿分稳健'],
        weaknesses: ['实验题漏看“未满足 $m \\ll M$”条件', '连接体临界与传送带共速后失分严重'],
        next_focus: '强制审题圈画关键词 + 攻克传送带/板块共性模型',
        records: [
          { q_no: '1', earned_score: 6 }, { q_no: '2', earned_score: 6 }, { q_no: '3', earned_score: 6 },
          { q_no: '4', earned_score: 4, error_cause_code: 'reading_miss', diagnosis: '漏选斜面粗糙且动摩擦因数相同时内力不变结论', mastery_status: 'pending' },
          { q_no: '5', earned_score: 0, error_cause_code: 'model_missing', diagnosis: '直接把最大静摩擦力当成外力上限', mastery_status: 'pending' },
          { q_no: '6', earned_score: 10, error_cause_code: 'reading_miss', diagnosis: 'a-F 图横轴截距对应“未平衡摩擦力”与“平衡过度”看反', mastery_status: 'pending' },
          { q_no: '7', earned_score: 14 },
          { q_no: '8', earned_score: 13, error_cause_code: 'process_stuck', diagnosis: '共速后摩擦力方向判错', mastery_status: 'pending' },
          { q_no: '9', earned_score: 14, error_cause_code: 'calc_mistake', diagnosis: '加速度联立正确但解方程算错 $t_{共}$', mastery_status: 'pending' }
        ]
      },
      {
        student_id: seniorIds['赵梓涵'], total_score: 71,
        ai_summary: '较上次提升 5 分，但瞬间突变弹簧不突变概念与板块/传送带相对运动方向判定仍是失分核心。',
        strengths: ['超重失重与常规斜面计算题进步明显'],
        weaknesses: ['轻绳与弹簧瞬时突变混淆', '传送带与板块模型相对滑动方向易判反'],
        next_focus: '单独补漏 15 分钟瞬时突变题型 + 紧跟小班传送带与板块专题',
        records: [
          { q_no: '1', earned_score: 6 },
          { q_no: '2', earned_score: 0, error_cause_code: 'concept_blur', diagnosis: '误以为剪断轻绳瞬间弹簧弹力也突变为 0', mastery_status: 'pending' },
          { q_no: '3', earned_score: 6 }, { q_no: '4', earned_score: 8 },
          { q_no: '5', earned_score: 0, error_cause_code: 'model_missing', diagnosis: '临界条件无从下手', mastery_status: 'pending' },
          { q_no: '6', earned_score: 14 }, { q_no: '7', earned_score: 14 },
          { q_no: '8', earned_score: 11, error_cause_code: 'process_stuck', diagnosis: '初速度为 0 放上传送带时的摩擦力方向与共速后混淆', mastery_status: 'pending' },
          { q_no: '9', earned_score: 12, error_cause_code: 'model_missing', diagnosis: '木板受木块摩擦力方向画反', mastery_status: 'pending' }
        ]
      },
      {
        student_id: seniorIds['孙铭泽'], total_score: 62,
        ai_summary: '较上次提升 4 分，基础题拿分率提高；但后两道综合大题耗时不足且基础受力正交分解仍不熟练。',
        strengths: ['基础单选与实验基本读数已开始稳定拿分'],
        weaknesses: ['斜面滑块上滑/下滑加速度公式混淆', '后两道压轴大题因前序耗时过多只能拿到第一问基础分'],
        next_focus: '先保基础与中档题（目标冲 75+），大题重点抓第一阶段列式抢步骤分',
        records: [
          { q_no: '1', earned_score: 6 },
          { q_no: '2', earned_score: 0, error_cause_code: 'concept_blur', diagnosis: '弹簧弹力不突变概念未巩固', mastery_status: 'pending' },
          { q_no: '3', earned_score: 6 },
          { q_no: '4', earned_score: 4, error_cause_code: 'formula_error', diagnosis: '连接体内力分配质量比记反', mastery_status: 'pending' },
          { q_no: '5', earned_score: 0, error_cause_code: 'model_missing', diagnosis: '未建立叠放临界模型', mastery_status: 'pending' },
          { q_no: '6', earned_score: 12, error_cause_code: 'step_unnorm', diagnosis: '逐差法求加速度有效数字位数错误', mastery_status: 'pending' },
          { q_no: '7', earned_score: 10, error_cause_code: 'formula_error', diagnosis: '下滑加速度漏写 $-\\mu g\\cos\\theta$', mastery_status: 'pending' },
          { q_no: '8', earned_score: 12, error_cause_code: 'process_stuck', diagnosis: '只完成共速前阶段', mastery_status: 'pending' },
          { q_no: '9', earned_score: 12, error_cause_code: 'time_short', diagnosis: '时间不够，第二问未写完', mastery_status: 'pending' }
        ]
      },
      {
        student_id: seniorIds['吴嘉怡'], total_score: 91,
        ai_summary: '突破 90 分大关！前 7 题仅在叠放临界多选丢 4 分，板块压轴题仅因相对位移边界讨论不严密扣 5 分，已具备冲刺 95+ 实力。',
        strengths: ['前 7 题几乎全对，倾斜传送带 18/18 满分', '物理建模速度与规范性均为全班标杆'],
        weaknesses: ['板块边界滑离判据讨论略简略'],
        next_focus: '课后额外配发 2 道高考压轴板块+弹簧组合拓展题',
        records: [
          { q_no: '1', earned_score: 6 }, { q_no: '2', earned_score: 6 }, { q_no: '3', earned_score: 6 },
          { q_no: '4', earned_score: 8 },
          { q_no: '5', earned_score: 4, error_cause_code: 'reading_miss', diagnosis: '漏选临界选项', mastery_status: 'pending' },
          { q_no: '6', earned_score: 14 }, { q_no: '7', earned_score: 14 }, { q_no: '8', earned_score: 18 },
          { q_no: '9', earned_score: 15, error_cause_code: 'step_unnorm', diagnosis: '共速后未书面验证木块是否已滑离木板右端扣 5 分', mastery_status: 'pending' }
        ]
      }
    ],
    course_plan: {
      title: '高一A班（6人）牛顿动力学共性攻坚计划（4讲）',
      stage: 'senior',
      class_id: seniorClassId,
      goal_summary: '基于12月月考6人矩阵诊断：集中消灭全班共性翻车点（叠放临界 6/6错、倾斜传送带 5/6错、板块模型 6/6错），同步实施高/中/基础三档分层巩固，目标下次期末全班均分提升 10+ 分。',
      total_sessions: 4,
      lessons: [
        {
          lesson_no: 1,
          title: '连接体与叠放物块临界极值三步法',
          phase: '短期抢分',
          scheduled_date: '2026-12-26',
          status: 'prepared',
          target_knowledge_codes: ['SH-03-03', 'SH-03-04'],
          objectives: '彻底解决 12 月月考 Q4/Q5 全班失分痛点，熟练掌握“整体求加速度 → 隔离无外力物块求临界 $a_m$ → 反推外力临界值 $F_m$”标准通法。',
          common_focus: '1. **内力分配速算**：两物块在粗糙斜面或水平面共加速时，只要动摩擦因数相同，内力满足 $T = \\dfrac{m_{\\text{后}}}{m_{\\text{总}}}F$，与倾角 $\\theta$ 及 $\\mu$ 无关。\n2. **叠放相对滑动临界**：先隔离**不受外力**的物块，令接触面静摩擦力达最大值 $f_m = \\mu m_1 g$，求最大共同加速度 $a_m$；再对整体列牛顿第二定律求临界外力 $F_m$。',
          individual_notes: [
            { student_id: seniorIds['陈思远'], student_name: '陈思远', focus: '重点盯多选题临界边界讨论，要求写出完整不等式再选' },
            { student_id: seniorIds['周雨桐'], student_name: '周雨桐', focus: '当堂上黑板演练“先隔离上物块再整体”的标准顺序' },
            { student_id: seniorIds['孙铭泽'], student_name: '孙铭泽', focus: '先补讲 5 分钟弹簧瞬时突变（Q2），课上确保完成基础叠放题' },
            { student_id: seniorIds['吴嘉怡'], student_name: '吴嘉怡', focus: '额外加练 1 道拉力作用在斜面叠放体上的高阶变式' }
          ],
          content_blocks: [
            {
              id: 'b1',
              type: 'method',
              title: '叠放临界“反序隔离”通法口诀',
              stem: '面对上下叠放物块 $A$、$B$ 受水平外力 $F$ 拉动的问题，严禁凭直觉猜谁先滑：\n① **假设一起加速**：整体法求共同加速度 $a = \\dfrac{F - f_{\\text{地}}}{m_A + m_B}$；\n② **隔离无外力物块**：计算它能获得的最大静摩擦加速度 $a_{\\max}$；\n③ **对比判滑**：当 $a \\le a_{\\max}$ 时保持相对静止；当 $a > a_{\\max}$ 时发生相对滑动。',
              solution: '教师强调：若地面也粗糙，务必先算地面最大静摩擦力，再判断是否先整体启动。',
              teacher_tip: '月考 Q5 全班 6 人全扣分，本方法务必用 10 分钟板书一步一步推完。'
            },
            {
              id: 'b2',
              type: 'example',
              title: '典例 1（月考 Q5 同源母题）水平叠放临界拉力',
              stem: '如图所示，质量分别为 $m_1 = 2\\ \\text{kg}$、$m_2 = 4\\ \\text{kg}$ 的物块 $A$、$B$ 叠放在光滑水平面上，$A$、$B$ 间的动摩擦因数 $\\mu = 0.3$（最大静摩擦力等于滑动摩擦力，$g = 10\\ \\text{m/s}^2$）。\n(1) 若水平拉力 $F$ 作用在 $B$ 上，求 $A$、$B$ 不发生相对滑动的最大拉力 $F_1$；\n(2) 若水平拉力 $F$ 改作用在 $A$ 上，求不发生相对滑动的最大拉力 $F_2$。',
              solution: '(1) 隔离 $A$：$a_{m1} = \\dfrac{\\mu m_1 g}{m_1} = \\mu g = 3\\ \\text{m/s}^2$；对整体：$F_1 = (m_1 + m_2) a_{m1} = 6 \\times 3 = 18\\ \\text{N}$。\n(2) 隔离 $B$：$a_{m2} = \\dfrac{\\mu m_1 g}{m_2} = \\dfrac{0.3 \\times 20}{4} = 1.5\\ \\text{m/s}^2$；对整体：$F_2 = (m_1 + m_2) a_{m2} = 6 \\times 1.5 = 9\\ \\text{N}$。',
              teacher_tip: '对比 (1)(2) 两问，让学生彻底明白“拉大块”与“拉小块”的临界拉力为何差 2 倍！'
            },
            {
              id: 'b3',
              type: 'variant',
              title: '变式 1（粗糙地面叠放临界判别）',
              stem: '在上题条件中，若 $B$ 与水平地面间也存在摩擦，动摩擦因数 $\\mu_2 = 0.1$，水平拉力 $F$ 作用在 $A$ 上。求当 $F = 10\\ \\text{N}$ 时，$A$、$B$ 各自的加速度大小。',
              solution: '地面对 $B$ 最大静摩擦力 $f_{\\text{地}m} = \\mu_2 (m_1+m_2)g = 6\\ \\text{N}$，$A$、$B$ 间最大静摩擦力 $f_{1m} = \\mu m_1 g = 6\\ \\text{N}$。因 $f_{1m} = f_{\\text{地}m}$，无论 $F$ 多大，$B$ 所受向右最大静摩擦都不超过地面最大静摩擦，故 $B$ 保持静止 $a_B = 0$；对 $A$：$a_A = \\dfrac{F - f_{1m}}{m_1} = \\dfrac{10 - 6}{2} = 2\\ \\text{m/s}^2$。',
              teacher_tip: '重点点拨李浩然、赵梓涵：切忌不检查 $B$ 能不能动就直接整体法！'
            }
          ],
          homework: '1. 必做：红笔订正 12 月月考 Q4、Q5 并写出“隔离对象”标注；\n2. 必做：完成《叠放临界 4 题过关卷》；\n3. 拔高（陈思远、吴嘉怡）：选做斜面叠放临界附加题 2 道。'
        },
        {
          lesson_no: 2,
          title: '倾斜传送带动力学突变与共速判据专项',
          phase: '短期抢分',
          scheduled_date: '2027-01-02',
          status: 'planned',
          target_knowledge_codes: ['SH-03-05'],
          objectives: '攻克 12 月月考 Q8（5/6人失分）：建立共速瞬间 $\\mu$ 与 $\\tan\\theta$ 大小比较的条件反射，精准绘制多段 v-t 图计算划痕长度。',
          common_focus: '倾斜传送带向下传送静止物块：\n- **共速前**（$v_{\\text{物}} < v_{\\text{带}}$）：滑动摩擦力沿斜面向下，$a_1 = g\\sin\\theta + \\mu g\\cos\\theta$；\n- **共速瞬间判定**：若 $\\mu \\ge \\tan\\theta$，则共速后匀速（静摩擦向上 $f = mg\\sin\\theta$）；若 $\\mu < \\tan\\theta$，则继续向下加速，滑动摩擦力突变为沿斜面向上，$a_2 = g\\sin\\theta - \\mu g\\cos\\theta$。',
          homework: '完成倾斜传送带“上行+下行”对比训练 3 题，每题必画 v-t 图。'
        },
        {
          lesson_no: 3,
          title: '板块模型多阶段受力分析与 v-t 图像法',
          phase: '中期补弱',
          scheduled_date: '2027-01-09',
          status: 'planned',
          target_knowledge_codes: ['SH-03-06'],
          objectives: '攻克 12 月月考 Q9（6/6人扣分）：规范地面正压力 $N_{\\text{地}} = (m_1+m_2)g$，掌握 v-t 图像三角形面积求相对位移 $\\Delta x$ 及“防滑离校验”。',
          common_focus: '板块三问必写清单：① 共速前 $a_1, a_2$；② 共速时间 $t_{\\text{共}}$ 与相对位移 $\\Delta x$（校验 $\\Delta x \\le L$）；③ 共速后是否一起减速还是分离。'
        },
        {
          lesson_no: 4,
          title: '必修一期末动力学综合模考与二刷验收',
          phase: '综合模考',
          scheduled_date: '2027-01-16',
          status: 'planned',
          target_knowledge_codes: ['SH-03-02', 'SH-03-04', 'SH-03-05', 'SH-03-06'],
          objectives: '对本月所有未销号错题（瞬时突变、叠放临界、倾斜传送带、板块模型）进行全真限时变式二刷验收，逐一销号。'
        }
      ]
    }
  });

  // 5. Create 1v1 Junior High School Physics Exam & Plan for 林子轩
  const jExamRes = db.prepare(`
    INSERT INTO exams (title, stage, exam_type, exam_date, full_score, student_id, notes)
    VALUES ('初三12月电学欧姆定律与电功率诊断卷', 'junior', '专题诊断', '2026-12-16', 100, ?, '1v1期中后电学专项排查')
  `).run(juniorStudentId);
  const jExamId = Number(jExamRes.lastInsertRowid);

  importAnalysisPayload(db, {
    exam_id: jExamId,
    exam_questions: [
      { q_no: '1', q_type: '单选题', full_score: 10, knowledge_code: 'JH-09-01', topic_label: '串并联电路故障排查', difficulty: '基础' },
      { q_no: '2', q_type: '单选题', full_score: 10, knowledge_code: 'JH-09-02', topic_label: '电压表测量对象判定', difficulty: '中档' },
      { q_no: '3', q_type: '单选题', full_score: 12, knowledge_code: 'JH-09-03', topic_label: '滑动变阻器动态电表示数变化', difficulty: '中档' },
      { q_no: '4', q_type: '实验题', full_score: 18, knowledge_code: 'JH-09-04', topic_label: '伏安法测小灯泡电功率与故障分析', difficulty: '中档' },
      { q_no: '5', q_type: '计算题', full_score: 25, knowledge_code: 'JH-10-02', topic_label: '多挡位电饭锅加热/保温档计算', difficulty: '中档' },
      { q_no: '6', q_type: '计算题', full_score: 25, knowledge_code: 'JH-10-03', topic_label: '动态电路安全取值范围与最大最小功率', difficulty: '压轴' }
    ],
    submissions: [
      {
        student_id: juniorStudentId,
        total_score: 79,
        ai_summary: '基础识图、故障判断与多挡位计算掌握良好；失分集中在 Q3 电压表跨接变阻器的动态变化与 Q6 串联电路四重安全约束求变阻器取值范围。',
        strengths: ['电路故障排查与多挡位加热/保温切换非常熟练', '实验题图像读数准确'],
        weaknesses: ['串联电路四重安全限制（电流表量程、小灯泡额定电流、电压表量程、变阻器最大阻值）漏列其中一项'],
        next_focus: '1v1 集中突破动态电路安全取值范围“四条红线列表法”',
        records: [
          { q_no: '1', earned_score: 10 },
          { q_no: '2', earned_score: 10 },
          { q_no: '3', earned_score: 6, error_cause_code: 'reading_miss', diagnosis: '未注意到电压表测的是滑动变阻器两端电压，按定值电阻规律错选', mastery_status: 'pending' },
          { q_no: '4', earned_score: 18 },
          { q_no: '5', earned_score: 23, error_cause_code: 'step_unnorm', diagnosis: '保温档总功率算对，但最后换算成千瓦时漏写单位换算步骤', mastery_status: 'pending' },
          { q_no: '6', earned_score: 12, error_cause_code: 'process_stuck', diagnosis: '只考虑了电流表量程 0.6 A，漏考虑电压表量程 3 V 对滑动变阻器最大阻值的限制', mastery_status: 'pending' }
        ],
        feedback: {
          title: '初三电学欧姆定律与电功率 · 1v1 诊断反馈',
          highlights: ['本次专题诊断 79 分，电路故障排查与多挡位用电器计算几乎全对', '伏安法实验题拿到满分 18/18，作图规范'],
          issues: [
            { topic: '动态电路安全取值范围与极值功率', cause: '多过程卡壳', detail: '第 6 题只校核了电流上限，漏掉了电压表量程对滑动变阻器最大阻值的约束，导致范围算宽丢 13 分。' },
            { topic: '电压表测量对象判定', cause: '审题漏条件', detail: '第 3 题未先标出电压表“抱谁”，导致滑片移动时示数变化方向判断相反。' }
          ],
          next_plan: [
            '1v1 第 1 讲：动态电路“四条红线安全表”专项——一次彻底解决中考电学压轴取值范围题',
            '1v1 第 2 讲：电热综合与焦耳定律压轴实战（同步穿插浮力力学滚动复习）'
          ],
          homework_tasks: [
            '用“去表画等效电路”法重画第 3、6 题电路简图',
            '完成 3 道中考真题动态电路极值范围过关题'
          ]
        }
      }
    ],
    course_plan: {
      title: '林子轩（初三1v1）中考电学压轴抢分计划（3讲）',
      stage: 'junior',
      student_id: juniorStudentId,
      goal_summary: '把电学模块从 79 分稳定推上 92+ 分，重点消灭动态电路安全取值范围与压轴电功率计算。',
      total_sessions: 3,
      lessons: [
        {
          lesson_no: 1,
          title: '动态电路安全取值范围“四条红线法”',
          phase: '短期抢分',
          scheduled_date: '2026-12-24',
          status: 'prepared',
          target_knowledge_codes: ['JH-09-03', 'JH-10-03'],
          objectives: '建立串联动态电路求变阻器取值范围的固定核对清单，做到 100% 不漏约束条件。',
          common_focus: '求滑动变阻器 $R_p$ 安全范围必查四条红线：\n1. **最大电流决定 $R_{p\\min}$**：$I_{\\max} = \\min(I_{\\text{灯额}}, I_{\\text{电流表}}, I_{\\text{变阻器}})$，进而 $R_{p\\min} = \\dfrac{U}{I_{\\max}} - R_0$；\n2. **电压表量程决定 $R_{p\\max}$**：若电压表测 $R_p$，则 $U_{p\\max} = U_{\\text{表}}$，由串联分压 $\\dfrac{R_{p\\max}}{R_0} = \\dfrac{U_{p\\max}}{U - U_{p\\max}}$，最后与变阻器铭牌最大阻值取较小值。',
          homework: '完成中考电学动态范围 3 道真题，每道必须列出“四条红线核对表”。'
        },
        {
          lesson_no: 2,
          title: '多挡位电热综合与比热容跨板块计算',
          phase: '中期补弱',
          scheduled_date: '2026-12-31',
          status: 'planned',
          target_knowledge_codes: ['JH-10-02', 'JH-10-04', 'JH-08-02'],
          objectives: '打通 $Q = cm\\Delta t$ 与 $W = Pt$ 结合热效率 $\\eta$ 的规范解题步骤，杜绝单位换算失分。'
        },
        {
          lesson_no: 3,
          title: '电学压轴二刷验收 + 浮力压强滚动复盘',
          phase: '长期拔高',
          scheduled_date: '2027-01-07',
          status: 'planned',
          target_knowledge_codes: ['JH-10-03', 'JH-06-05'],
          objectives: '完成林子轩本次电学错题二刷销号，启动中考力学浮力液面变化专题衔接。'
        }
      ]
    }
  });

  // Add a couple of post-class quick checkins
  db.prepare(`
    INSERT INTO class_checkins (student_id, checkin_date, focus_level, mastery_level, homework_done, quick_note)
    VALUES (?, '2026-12-19', '专注', '基本掌握', '高质量完成', '月考讲评时主动总结了共速判据，状态很好')
  `).run(seniorIds['周雨桐']);
  db.prepare(`
    INSERT INTO class_checkins (student_id, checkin_date, focus_level, mastery_level, homework_done, quick_note)
    VALUES (?, '2026-12-19', '略分心', '仍需巩固', '部分完成', '受力图仍习惯心算不画，下节课需盯紧当堂画图')
  `).run(seniorIds['孙铭泽']);

  return {
    seeded: true,
    seniorClassId,
    exam1Id,
    exam2Id,
    juniorStudentId,
    jExamId
  };
}

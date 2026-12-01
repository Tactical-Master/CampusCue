import { useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, Check, CheckCircle2, Eye, Gamepad2, GraduationCap, ImagePlus, ListChecks, MapPin, RotateCcw, ScanFace, Shuffle, Sparkles, Target, Trophy, UserRound, UsersRound, X } from 'lucide-react';
import { CADRE_ROLES, getCadreRole, getStudentTags } from '../data';
import TagPicker from '../components/TagPicker';
import { PageHeader, Badge, Button, EmptyState } from '../components/ui';
import { useWorkbench } from '../store/WorkbenchContext';
import type { PageKey, Student } from '../types';
import { buildGameDeck, evaluateGuess, GAME_ROUNDS, MAX_ROUND_SCORE, type GameGuess, type GameResult } from '../lib/gameEngine';
import { inferClassGrade } from '../lib/classEngine';

const ethnicities = ['汉族', '蒙古族', '回族', '藏族', '维吾尔族', '苗族', '彝族', '壮族', '布依族', '朝鲜族', '满族', '侗族', '瑶族', '白族', '土家族', '哈尼族', '哈萨克族', '傣族', '黎族', '傈僳族', '佤族', '畲族', '高山族', '拉祜族', '水族', '东乡族', '纳西族', '景颇族', '柯尔克孜族', '土族', '达斡尔族', '仫佬族', '羌族', '布朗族', '撒拉族', '毛南族', '仡佬族', '锡伯族', '阿昌族', '普米族', '塔吉克族', '怒族', '乌孜别克族', '俄罗斯族', '鄂温克族', '德昂族', '保安族', '裕固族', '京族', '塔塔尔族', '独龙族', '鄂伦春族', '赫哲族', '门巴族', '珞巴族', '基诺族'];
const emptyGuess = (): GameGuess => ({ name: '', gender: '', origin: '', ethnicity: '', role: '', tags: [] });

type GameStatus = 'idle' | 'playing' | 'finished';
type ChallengeMode = 'random' | 'class' | 'grade' | 'custom';
type RandomScope = 'all' | 'grade' | 'class';

const challengeModes: { value: ChallengeMode; label: string; description: string; icon: typeof Shuffle }[] = [
  { value: 'random', label: '随机人数', description: '自定人数，随机抽取', icon: Shuffle },
  { value: 'class', label: '全班挑战', description: '一个班级全部参与', icon: UsersRound },
  { value: 'grade', label: '全年级挑战', description: '该年级全部班级参与', icon: GraduationCap },
  { value: 'custom', label: '自选班级', description: '自由组合多个班级', icon: ListChecks },
];

export default function RecognitionGame({ onOpenStudent, onNavigate }: { onOpenStudent: (studentNo: string) => void; onNavigate: (page: PageKey) => void }) {
  const { state, photoFor } = useWorkbench();
  const [status, setStatus] = useState<GameStatus>('idle');
  const [mode, setMode] = useState<ChallengeMode>('random');
  const [randomScope, setRandomScope] = useState<RandomScope>('all');
  const [selectedClass, setSelectedClass] = useState(state.classes[0]?.name ?? '');
  const [selectedGrade, setSelectedGrade] = useState(state.classes[0]?.grade ?? '');
  const [customClassNames, setCustomClassNames] = useState<string[]>([]);
  const [randomCount, setRandomCount] = useState(String(GAME_ROUNDS));
  const [deck, setDeck] = useState<Student[]>([]);
  const [round, setRound] = useState(0);
  const [phase, setPhase] = useState<'guess' | 'reveal'>('guess');
  const [guess, setGuess] = useState<GameGuess>(emptyGuess);
  const [results, setResults] = useState<GameResult[]>([]);

  const available = useMemo(() => state.students.filter((student) => photoFor(student)), [state.students, photoFor]);
  const classNames = useMemo(() => Array.from(new Set([...state.classes.map((item) => item.name), ...state.students.map((student) => student.班级)].filter(Boolean))), [state.classes, state.students]);
  const classPhotoCounts = useMemo(() => new Map(classNames.map((name) => [name, available.filter((student) => student.班级 === name).length])), [classNames, available]);
  const classGrades = useMemo(() => new Map(classNames.map((name) => {
    const grade = state.classes.find((item) => item.name === name)?.grade || inferClassGrade(name);
    return [name, grade && grade !== '待设置' ? grade : '未设置年级'];
  })), [classNames, state.classes]);
  const grades = useMemo(() => Array.from(new Set(classGrades.values())), [classGrades]);
  const gradePhotoCount = (grade: string) => classNames.reduce((sum, name) => sum + (classGrades.get(name) === grade ? classPhotoCounts.get(name) ?? 0 : 0), 0);
  const activeClass = classNames.includes(selectedClass) ? selectedClass : classNames[0] ?? '';
  const activeGrade = grades.includes(selectedGrade) ? selectedGrade : grades[0] ?? '';
  const scopedClassNames = useMemo(() => {
    if (mode === 'custom') return customClassNames.filter((name) => classNames.includes(name));
    if (mode === 'class') return activeClass ? [activeClass] : [];
    if (mode === 'grade') return classNames.filter((name) => classGrades.get(name) === activeGrade);
    if (randomScope === 'class') return activeClass ? [activeClass] : [];
    if (randomScope === 'grade') return classNames.filter((name) => classGrades.get(name) === activeGrade);
    return classNames;
  }, [mode, customClassNames, classNames, classGrades, activeClass, activeGrade, randomScope]);
  const scopedStudents = useMemo(() => {
    const names = new Set(scopedClassNames);
    return available.filter((student) => names.has(student.班级));
  }, [available, scopedClassNames]);
  const origins = useMemo(() => Array.from(new Set(scopedStudents.map((student) => student.学生生源地).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'zh-CN')), [scopedStudents]);
  const tagOptions = useMemo(() => Array.from(new Set(scopedStudents.flatMap(getStudentTags))), [scopedStudents]);
  const requestedCount = Number(randomCount);
  const randomCountValid = randomCount.trim() !== '' && Number.isInteger(requestedCount) && requestedCount >= 1;
  const plannedCount = mode === 'random' ? Math.min(randomCountValid ? requestedCount : 0, scopedStudents.length) : scopedStudents.length;
  const canStart = scopedStudents.length > 0 && (mode !== 'random' || randomCountValid);
  const current = deck[round];
  const totalScore = results.reduce((sum, result) => sum + result.evaluation.score, 0);
  const maxScore = deck.length * MAX_ROUND_SCORE;
  const correctNames = results.filter((result) => result.evaluation.name).length;
  const missed = results.filter((result) => !result.evaluation.name || !result.evaluation.gender || !result.evaluation.origin || !result.evaluation.ethnicity || !result.evaluation.role || !result.evaluation.tags);
  const scopeLabel = mode === 'class' ? activeClass : mode === 'grade' ? `${activeGrade}全部班级` : mode === 'custom' ? `自选${scopedClassNames.length}个班级` : randomScope === 'class' ? activeClass : randomScope === 'grade' ? `${activeGrade}全部班级` : '全部班级';
  const challengeLabel = mode === 'random' ? `随机挑战 · ${plannedCount}人` : `${challengeModes.find((item) => item.value === mode)?.label ?? '挑战'} · ${scopeLabel}`;

  const startGame = () => {
    if (!canStart) return;
    const nextDeck = buildGameDeck(scopedStudents, mode === 'random' ? plannedCount : scopedStudents.length);
    if (!nextDeck.length) return;
    setDeck(nextDeck);
    setRound(0);
    setPhase('guess');
    setGuess(emptyGuess());
    setResults([]);
    setStatus('playing');
  };

  const revealAnswer = (event: FormEvent) => {
    event.preventDefault();
    if (!current || phase !== 'guess') return;
    setResults((existing) => [...existing, { student: current, guess, evaluation: evaluateGuess(current, guess) }]);
    setPhase('reveal');
  };

  const nextRound = () => {
    if (round + 1 >= deck.length) {
      setStatus('finished');
      return;
    }
    setRound((value) => value + 1);
    setGuess(emptyGuess());
    setPhase('guess');
  };

  return <div className="recognition-page">
    <PageHeader eyebrow="MEET YOUR STUDENTS" title="认人挑战" description="看照片、记姓名、认信息，在轻松的练习中熟悉每一位同学。" actions={status !== 'idle' ? <Button icon={<RotateCcw size={16} />} onClick={() => setStatus('idle')}>调整挑战设置</Button> : <Badge tone="purple"><Sparkles size={13} />辅导员记忆训练</Badge>} />

    {status === 'idle' && <section className="recognition-hero">
      <div className="recognition-hero-copy">
        <Badge tone="purple"><ScanFace size={14} />照片识人 · 信息记忆</Badge>
        <h2>下一次见面，<br />一眼就叫出他们的名字。</h2>
        <p>挑战范围与人数由你决定：可以随机练习、全班挑战、全年级挑战，也可以自选多个班级组合。先根据照片猜一猜，再揭晓姓名、性别、生源地、民族、班委职务和标签。</p>
        <div className="recognition-hero-points"><span><CheckCircle2 size={16} />范围与人数自定义</span><span><CheckCircle2 size={16} />同轮学生不重复</span><span><CheckCircle2 size={16} />答错可集中复习</span><span><CheckCircle2 size={16} />不展示住址等隐私</span></div>
        <div className="recognition-config">
          <div className="recognition-config-heading"><div><strong>挑战设置</strong><span>选择范围和出题方式</span></div><Badge tone="purple">{scopedStudents.length} 人有照片</Badge></div>
          <div className="recognition-mode-grid" role="radiogroup" aria-label="挑战模式">
            {challengeModes.map((item) => { const Icon = item.icon; return <button type="button" role="radio" aria-checked={mode === item.value} key={item.value} className={mode === item.value ? 'selected' : ''} onClick={() => setMode(item.value)}><Icon size={17} /><strong>{item.label}</strong><span>{item.description}</span>{mode === item.value && <Check size={14} className="recognition-mode-check" />}</button>; })}
          </div>
          <div className="recognition-config-fields">
            {mode === 'random' && <>
              <label className="recognition-scope"><span>随机范围</span><select value={randomScope} onChange={(event) => setRandomScope(event.target.value as RandomScope)}><option value="all">全部班级（{available.length}人）</option><option value="grade">指定年级（{gradePhotoCount(activeGrade)}人）</option><option value="class">指定班级</option></select></label>
              {randomScope === 'grade' && <label className="recognition-scope"><span>选择年级</span><select value={activeGrade} onChange={(event) => setSelectedGrade(event.target.value)} disabled={!grades.length}>{grades.map((grade) => <option key={grade} value={grade}>{grade}（{gradePhotoCount(grade)}人）</option>)}</select></label>}
              {randomScope === 'class' && <label className="recognition-scope"><span>选择班级</span><select value={activeClass} onChange={(event) => setSelectedClass(event.target.value)} disabled={!classNames.length}>{classNames.length ? classNames.map((name) => <option key={name} value={name}>{name}（{classPhotoCounts.get(name) ?? 0}人）</option>) : <option value="">暂无班级</option>}</select></label>}
              <label className="recognition-scope recognition-count-field"><span>挑战人数</span><input type="number" min="1" max={Math.max(scopedStudents.length, 1)} step="1" value={randomCount} onChange={(event) => setRandomCount(event.target.value)} aria-label="随机挑战人数" /></label>
            </>}
            {mode === 'class' && <label className="recognition-scope recognition-wide-field"><span>选择班级</span><select value={activeClass} onChange={(event) => setSelectedClass(event.target.value)} disabled={!classNames.length}>{classNames.length ? classNames.map((name) => <option key={name} value={name}>{name}（{classPhotoCounts.get(name) ?? 0}人）</option>) : <option value="">暂无班级</option>}</select></label>}
            {mode === 'grade' && <label className="recognition-scope recognition-wide-field"><span>选择年级</span><select value={activeGrade} onChange={(event) => setSelectedGrade(event.target.value)} disabled={!grades.length}>{grades.map((grade) => <option key={grade} value={grade}>{grade}（{gradePhotoCount(grade)}人）</option>)}</select></label>}
            {mode === 'custom' && <fieldset className="recognition-class-picker"><legend>选择参与班级</legend><div className="recognition-class-picker-actions"><button type="button" onClick={() => setCustomClassNames(classNames)}>全选</button><button type="button" onClick={() => setCustomClassNames([])}>清空</button></div><div className="recognition-class-options">{classNames.map((name) => <label key={name}><input type="checkbox" checked={customClassNames.includes(name)} onChange={(event) => setCustomClassNames((existing) => event.target.checked ? [...existing, name] : existing.filter((item) => item !== name))} /><span>{name}</span><em>{classPhotoCounts.get(name) ?? 0}人</em></label>)}{!classNames.length && <p>暂无可选班级，请先导入学生。</p>}</div></fieldset>}
          </div>
          <div className="recognition-config-summary"><div><span>本轮范围</span><strong>{scopeLabel}</strong></div><div><span>挑战人数</span><strong>{plannedCount} 人</strong></div></div>
          {mode === 'random' && !randomCountValid && <p className="recognition-config-warning">请输入大于 0 的整数人数。</p>}
          {mode === 'random' && randomCountValid && requestedCount > scopedStudents.length && <p className="recognition-config-warning">当前范围仅有 {scopedStudents.length} 位有照片的学生，本轮将挑战全部 {scopedStudents.length} 人。</p>}
          {!scopedStudents.length && <p className="recognition-config-warning">当前范围没有有照片的学生，请调整范围或先补录照片。</p>}
          <Button variant="primary" icon={<Gamepad2 size={18} />} disabled={!canStart} onClick={startGame}>开始挑战（{plannedCount}人）</Button>
        </div>
        {!available.length && <div className="recognition-no-photo"><ImagePlus size={19} /><span>暂无可用于挑战的学生照片。</span><button onClick={() => onNavigate('photo-manager')}>去补录照片</button></div>}
      </div>
      <div className="recognition-hero-visual" aria-hidden="true">
        <div className="recognition-orbit recognition-orbit-one" /><div className="recognition-orbit recognition-orbit-two" />
        <div className="recognition-photo recognition-photo-back">{available[1] ? <img src={photoFor(available[1])} alt="" /> : <UserRound size={42} />}</div>
        <div className="recognition-photo recognition-photo-front">{available[0] ? <img src={photoFor(available[0])} alt="" /> : <UserRound size={58} />}<span><ScanFace size={17} />TA是谁？</span></div>
        <div className="recognition-floating-tag recognition-tag-name"><span>姓名</span><strong>？</strong></div>
        <div className="recognition-floating-tag recognition-tag-origin"><MapPin size={17} /><div><span>生源地</span><strong>猜一猜</strong></div></div>
        <div className="recognition-floating-tag recognition-tag-score"><Trophy size={18} /><strong>满分 {MAX_ROUND_SCORE}</strong></div>
      </div>
    </section>}

    {status === 'idle' && <div className="recognition-intro-grid">
      <div className="recognition-step"><span>01</span><div><strong>看照片</strong><p>随机出现一位同学，先回忆姓名和基本信息。</p></div><Eye size={22} /></div>
      <div className="recognition-step"><span>02</span><div><strong>填答案</strong><p>填写姓名，选择性别、生源地、民族、班委职务和标签。</p></div><ScanFace size={22} /></div>
      <div className="recognition-step"><span>03</span><div><strong>揭晓成绩</strong><p>查看正确答案与得分，继续挑战下一位。</p></div><Trophy size={22} /></div>
    </div>}

    {status === 'playing' && current && <div className="recognition-game">
      <div className="recognition-game-status">
        <div className="recognition-round"><span>第 <strong>{round + 1}</strong> / {deck.length} 轮</span><Badge tone="purple">{challengeLabel}</Badge></div>
        <div className="recognition-progress"><i style={{ width: `${((round + (phase === 'reveal' ? 1 : 0)) / deck.length) * 100}%` }} /></div>
        <div className="recognition-score"><Trophy size={18} /><span>当前得分</span><strong>{totalScore}</strong></div>
      </div>

      <div className="recognition-game-grid">
        <div className="recognition-photo-panel">
          <div className="recognition-photo-label"><ScanFace size={16} />{phase === 'guess' ? '仔细观察，TA是谁？' : '答案已揭晓'}</div>
          <GamePhoto student={current} />
          <p>{phase === 'guess' ? '先在心里想一想，再填写右侧答案' : '对照答案，记住这位同学'}</p>
        </div>

        <section className={`recognition-answer-panel ${phase === 'reveal' ? 'is-revealed' : ''}`}>
          {phase === 'guess' ? <form onSubmit={revealAnswer}>
            <div className="recognition-form-heading"><div><h2>写出你的答案</h2><p>不确定的字段可以留空，姓名10分，其余项目各5分；标签需全部选对。</p></div><Badge tone="blue">最高 {MAX_ROUND_SCORE} 分</Badge></div>
            <label className="form-field recognition-name-field">这位同学叫什么？<input autoFocus value={guess.name} onChange={(event) => setGuess({ ...guess, name: event.target.value })} placeholder="请输入姓名" maxLength={20} autoComplete="off" /></label>
            <div className="recognition-form-grid recognition-role-grid">
              <div className="form-field recognition-gender-field"><span>性别</span><div>{['男', '女', '其他'].map((gender) => <button type="button" key={gender} className={guess.gender === gender ? 'selected' : ''} aria-pressed={guess.gender === gender} onClick={() => setGuess({ ...guess, gender })}>{gender}</button>)}</div></div>
              <label className="form-field">班委职务<select value={guess.role} onChange={(event) => setGuess({ ...guess, role: event.target.value })}><option value="">请选择职务</option>{CADRE_ROLES.map((role) => <option key={role}>{role}</option>)}</select></label>
            </div>
            <div className="recognition-form-grid">
              <label className="form-field">来自哪里？<select value={guess.origin} onChange={(event) => setGuess({ ...guess, origin: event.target.value })}><option value="">请选择生源地</option>{origins.map((origin) => <option key={origin}>{origin}</option>)}</select></label>
              <label className="form-field">是什么民族？<select value={guess.ethnicity} onChange={(event) => setGuess({ ...guess, ethnicity: event.target.value })}><option value="">请选择民族</option>{ethnicities.map((ethnicity) => <option key={ethnicity}>{ethnicity}</option>)}</select></label>
            </div>
            <div className="recognition-tags-field"><TagPicker compact label="学生标签（可多选）" value={guess.tags} onChange={(tags) => setGuess({ ...guess, tags })} suggestions={tagOptions} /></div>
            <div className="recognition-form-footer"><span><Target size={15} />相信你的第一印象</span><Button type="submit" variant="primary" icon={<Eye size={17} />}>揭晓答案</Button></div>
          </form> : <div>
            <div className="recognition-reveal-heading"><div><Badge tone="green"><CheckCircle2 size={13} />答案揭晓</Badge><h2>{current.姓名}<span>{current.性别}</span></h2><p>{current.学号} · {current.班级}</p><div className="recognition-reveal-meta"><Badge tone={getCadreRole(current) === '普通学生' ? 'neutral' : 'purple'}>{getCadreRole(current) === '普通学生' ? '普通学生 · 无班委职务' : `班委 · ${getCadreRole(current)}`}</Badge>{getStudentTags(current).map((tag) => <Badge key={tag} tone="purple">{tag}</Badge>)}</div></div><div className="recognition-round-score"><strong>{results[round]?.evaluation.score ?? 0}</strong><span>/ {MAX_ROUND_SCORE} 分</span></div></div>
            <div className="recognition-answer-list">
              <AnswerRow label="姓名" guess={guess.name} answer={current.姓名} correct={!!results[round]?.evaluation.name} points={10} />
              <AnswerRow label="性别" guess={guess.gender} answer={current.性别} correct={!!results[round]?.evaluation.gender} points={5} />
              <AnswerRow label="生源地" guess={guess.origin} answer={current.学生生源地 || '未录入'} correct={!!results[round]?.evaluation.origin} points={5} />
              <AnswerRow label="民族" guess={guess.ethnicity} answer={current.民族 || '未录入'} correct={!!results[round]?.evaluation.ethnicity} points={5} />
              <AnswerRow label="班委职务" guess={guess.role} answer={getCadreRole(current)} correct={!!results[round]?.evaluation.role} points={5} />
              <AnswerRow label="学生标签" guess={guess.tags.join('、')} answer={getStudentTags(current).join('、') || '无标签'} correct={!!results[round]?.evaluation.tags} points={5} />
            </div>
            <div className="recognition-reveal-footer"><button className="link-button" onClick={() => onOpenStudent(current.学号)}>查看完整画像<ArrowRight size={15} /></button><Button variant="primary" onClick={nextRound}>{round + 1 >= deck.length ? '查看本轮成绩' : '下一位同学'}<ArrowRight size={16} /></Button></div>
          </div>}
        </section>
      </div>
    </div>}

    {status === 'finished' && <section className="recognition-result">
      <div className="recognition-trophy"><Trophy size={42} /></div>
      <Badge tone="green"><CheckCircle2 size={14} />本轮挑战完成</Badge>
      <h2>{correctNames === deck.length ? '太棒了，全部名字都记住了！' : correctNames >= deck.length * 0.6 ? '不错，已经认识了大多数同学！' : '别着急，再练一轮会更熟悉！'}</h2>
      <p>本轮“{challengeLabel}”共挑战 {deck.length} 位同学，记住姓名 {correctNames} 人，继续练习让每一张脸都变成熟悉的名字。</p>
      <div className="recognition-result-stats"><div><span>总得分</span><strong>{totalScore}<small> / {maxScore}</small></strong></div><div><span>姓名正确</span><strong>{correctNames}<small> / {deck.length}人</small></strong></div><div><span>需复习</span><strong>{missed.length}<small> 人</small></strong></div></div>
      <div className="recognition-result-actions"><Button variant="primary" icon={<RotateCcw size={17} />} onClick={startGame}>再挑战一轮</Button><Button onClick={() => setStatus('idle')}>调整挑战设置</Button></div>
      {!!missed.length && <div className="recognition-review"><div className="recognition-review-heading"><div><h3>重点复习</h3><p>这些同学的姓名或信息还没完全答对，可以再熟悉一下。</p></div><Badge tone="orange">{missed.length}人</Badge></div><div className="recognition-review-list">{missed.map((result) => <button key={result.student.学号} onClick={() => onOpenStudent(result.student.学号)}><GamePhoto student={result.student} /><div><strong>{result.student.姓名}</strong><span>{result.student.性别} · {result.student.学生生源地 || '生源地未录入'}</span><span>{result.student.民族 || '民族未录入'} · {getCadreRole(result.student)}</span><span>{getStudentTags(result.student).join('、') || '无标签'} · {result.student.班级}</span></div><ArrowRight size={16} /></button>)}</div></div>}
    </section>}

    {status === 'playing' && !current && <EmptyState title="本轮挑战已结束" description="请返回挑战首页重新开始。" action={<Button onClick={() => setStatus('idle')}>返回首页</Button>} />}
  </div>;
}

function GamePhoto({ student }: { student: Student }) {
  const [failed, setFailed] = useState(false);
  const src = useWorkbench().photoFor(student);
  return <div className="recognition-game-photo">{!failed && src ? <img src={src} alt="待识别的学生照片" onError={() => setFailed(true)} /> : <div className="recognition-photo-error"><UserRound size={54} /><span>照片加载失败</span></div>}</div>;
}

function AnswerRow({ label, guess, answer, correct, points }: { label: string; guess: string; answer: string; correct: boolean; points: number }) {
  return <div className={`recognition-answer-row ${correct ? 'correct' : 'incorrect'}`}><span className="recognition-answer-icon">{correct ? <Check size={16} /> : <X size={16} />}</span><strong>{label}</strong><div><span>你的答案</span><p>{guess || '未作答'}</p></div><ArrowRight size={15} /><div><span>正确答案</span><p>{answer}</p></div><em>{correct ? `+${points}` : '0'}</em></div>;
}

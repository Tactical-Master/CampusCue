import { useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { PRESET_STUDENT_TAGS } from '../data';

interface TagPickerProps {
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  label?: string;
  compact?: boolean;
}

export default function TagPicker({ value, onChange, suggestions = PRESET_STUDENT_TAGS, label = '学生标签', compact = false }: TagPickerProps) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const options = Array.from(new Set([...suggestions, ...PRESET_STUDENT_TAGS]));

  const addTags = (text: string) => {
    const additions = text.split(/[、,，]/).map((tag) => tag.trim()).filter(Boolean);
    if (!additions.length) return;
    if (additions.some((tag) => tag.length > 12)) { setError('单个标签最多12个字。'); return; }
    const next = Array.from(new Set([...value, ...additions])).slice(0, 8);
    if (next.length === value.length && additions.every((tag) => value.includes(tag))) { setError('这些标签已经添加。'); return; }
    onChange(next);
    setDraft('');
    setError('');
  };

  const toggle = (tag: string) => {
    onChange(value.includes(tag) ? value.filter((item) => item !== tag) : [...value, tag].slice(0, 8));
    setError('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      event.preventDefault();
      addTags(draft);
    }
    if (event.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
  };

  return <div className={`tag-picker ${compact ? 'tag-picker-compact' : ''}`}>
    <div className="tag-picker-heading"><span>{label}</span><small>可多选，最多8个</small></div>
    <div className="tag-picker-selected">
      {value.map((tag) => <span className="editable-tag" key={tag}>{tag}<button type="button" aria-label={`移除标签${tag}`} onClick={() => toggle(tag)}><X size={12} /></button></span>)}
      {!value.length && <span className="tag-picker-empty">暂未选择标签</span>}
      <div className="tag-picker-input"><input value={draft} onChange={(event) => { setDraft(event.target.value); setError(''); }} onKeyDown={handleKeyDown} placeholder="输入自定义标签" maxLength={24} aria-label="自定义学生标签" /><button type="button" aria-label="添加自定义标签" disabled={!draft.trim()} onClick={() => addTags(draft)}><Plus size={14} /></button></div>
    </div>
    <div className="tag-picker-options">{options.map((tag) => <button type="button" key={tag} className={value.includes(tag) ? 'selected' : ''} aria-pressed={value.includes(tag)} onClick={() => toggle(tag)}>{tag}</button>)}</div>
    {error && <p className="tag-picker-error" role="alert">{error}</p>}
  </div>;
}

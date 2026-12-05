import { useId } from 'react';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export type MessageTone = 'success' | 'error' | 'warning';
type FieldOptions = {
  label: ReactNode;
  full?: boolean;
  feedback?: { tone: MessageTone; text: string };
};

type NativeFieldProps =
  | { control: 'input'; input: InputHTMLAttributes<HTMLInputElement>; trailing?: ReactNode }
  | { control: 'select'; input: SelectHTMLAttributes<HTMLSelectElement> }
  | { control: 'textarea'; input: TextareaHTMLAttributes<HTMLTextAreaElement> };

export function Field({ label, full, feedback, ...field }: FieldOptions & NativeFieldProps) {
  const generatedId = useId();
  const id = field.input.id ?? generatedId;
  const messageId = id + '-message';
  const attributes = {
    id,
    className: ['field-control', field.input.className].filter(Boolean).join(' '),
    'aria-invalid': feedback?.tone === 'error' || field.input['aria-invalid'],
    'aria-describedby': [field.input['aria-describedby'], feedback && messageId].filter(Boolean).join(' ') || undefined
  };
  return <div className={full ? 'field full' : 'field'}>
    <label htmlFor={id}>{label}</label>
    {field.control === 'input' ? field.trailing
      ? <div className="field-with-action"><input {...field.input} {...attributes} />{field.trailing}</div>
      : <input {...field.input} {...attributes} />
      : field.control === 'select' ? <select {...field.input} {...attributes} />
      : <textarea {...field.input} {...attributes} />}
    {feedback ? <p id={messageId} className={'field-message is-' + feedback.tone}>{feedback.text}</p> : null}
  </div>;
}

export function Checkbox({ label, feedback, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & Pick<FieldOptions, 'label' | 'feedback'>) {
  const generatedId = useId();
  const id = input.id ?? generatedId;
  const messageId = id + '-message';
  return <div className="checkbox-field">
    <input {...input} id={id} type="checkbox" aria-invalid={feedback?.tone === 'error' || input['aria-invalid']}
      aria-describedby={[input['aria-describedby'], feedback && messageId].filter(Boolean).join(' ') || undefined} />
    <label htmlFor={id}>{label}</label>
    {feedback ? <p id={messageId} className={'field-message is-' + feedback.tone}>{feedback.text}</p> : null}
  </div>;
}

export function Notice({ tone, children }: { tone: MessageTone; children: ReactNode }) {
  return <p className={'notice is-' + tone}>{children}</p>;
}

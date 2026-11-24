import type { FieldDef, TableValue } from '../../schema/types';
import { cn } from '@/lib/cn';

interface Props {
  field: FieldDef;
  value: TableValue;
  onChange: (v: TableValue) => void;
  readOnly?: boolean;
}

export function TableField({ field, value, onChange, readOnly }: Props) {
  const rows = field.rows ?? [];
  const columns = field.columns ?? [];
  const data = value ?? {};

  const setCell = (rowKey: string, colKey: string, cell: string) => {
    if (readOnly) return;
    onChange({ ...data, [rowKey]: { ...(data[rowKey] ?? {}), [colKey]: cell } });
  };

  return (
    <div>
      <span className="label">{field.label}</span>
      <div className="table-scroll overflow-x-auto rounded-lg border border-divider">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-bg text-left text-xs font-semibold text-ink-muted">
              <th className="px-3 py-2">Item</th>
              {columns.map((c) => (
                <th key={c.key} className="px-3 py-2">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-divider">
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="px-3 py-2 font-medium text-ink">{row.label}</td>
                {columns.map((c) => {
                  const fixed = row.fixed?.[c.key];
                  const isReadonly = readOnly || c.readonly || fixed != null;
                  const cellValue = fixed ?? data[row.key]?.[c.key] ?? '';
                  return (
                    <td key={c.key} className="px-2 py-1.5">
                      {isReadonly ? (
                        <span className={cn('text-ink', (c.readonly || fixed != null) && 'text-ink-muted')}>
                          {cellValue || 'Não informado'}
                        </span>
                      ) : (
                        <input
                          type={c.type === 'number' ? 'number' : 'text'}
                          inputMode={c.type === 'number' ? 'decimal' : undefined}
                          value={cellValue}
                          onChange={(e) => setCell(row.key, c.key, e.target.value)}
                          className="input-field h-9 py-1"
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

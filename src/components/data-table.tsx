import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./ui/button";

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  loading?: boolean;
  error?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  toolbar?: ReactNode;
  pagination?: boolean;
}

export function DataTable<T>({
  data,
  columns,
  loading,
  error,
  emptyTitle = "未发现记录",
  emptyDescription = "调整搜索或筛选条件后重试。",
  hasPrevious,
  hasNext,
  onPrevious,
  onNext,
  toolbar,
  pagination = true,
}: DataTableProps<T>) {
  // TanStack Table deliberately returns stateful functions; React Compiler must not memoize it.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({ data, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <section className="wl-panel wl-data-panel">
      <div className="wl-panel__marker">DATA_STREAM // LIVE</div>
      {toolbar ? <div className="wl-toolbar">{toolbar}</div> : null}
      <div className="wl-table-wrap">
        <table className="wl-table">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length}>
                  <div className="wl-table-state"><LoaderCircle className="wl-spin" /> 正在同步数据…</div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={columns.length}>
                  <div className="wl-table-state wl-table-state--error">连接失败 // {error}</div>
                </td>
              </tr>
            ) : table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length}>
                  <div className="wl-empty">
                    <strong>{emptyTitle}</strong>
                    <span>{emptyDescription}</span>
                  </div>
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pagination ? (
        <footer className="wl-pagination">
          <span>{data.length} 条当前记录 · CURSOR MODE</span>
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onPrevious}
              disabled={!hasPrevious || loading}
            >
              <ChevronLeft size={15} /> 上一页
            </Button>
            <Button variant="ghost" size="sm" onClick={onNext} disabled={!hasNext || loading}>
              下一页 <ChevronRight size={15} />
            </Button>
          </div>
        </footer>
      ) : null}
    </section>
  );
}

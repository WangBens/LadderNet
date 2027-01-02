import {
  getContactSpan,
  getGridSymbolTokens,
  type GridCellSymbol,
  type GridCompileError,
  type GridSearchMatch,
  type PlcMemory,
  type RungGrid,
  type RungPowerFlow,
} from '@laddernet/core-plc';
import { IconKeyboard, IconX } from '@tabler/icons-react';
import type { CSSProperties, MutableRefObject, ReactNode } from 'react';
import type { GridCursor } from '../../store/gridEditOps.js';
import {
  contactGraphic,
  getOutputLiveReadout,
  type DragState,
  type RungZoneMeta,
} from './ladderHelpers.js';

interface LadderRungRowProps {
  rung: RungGrid;
  rungIdx: number;
  meta: RungZoneMeta;
  readOnly: boolean;
  plcPoweredLive: boolean;
  plcMemory: PlcMemory | null;
  showDeviceComments: boolean;
  deviceComments?: Record<string, string>;
  isDirty: boolean;
  rungHasError: boolean;
  rungFlow: RungPowerFlow | null;
  cursor: GridCursor;
  dragState: DragState | null;
  errorByCellKey: Map<string, GridCompileError>;
  focusedErrorCellKey: string | null;
  focusedErrorPulseKey: number;
  isTutorHighlighted?: boolean;
  searchMatchCellKeys: Set<string>;
  commentMatched: boolean;
  activeSearchMatch: GridSearchMatch | null;
  canDeleteRung: boolean;
  rungBandRefs: MutableRefObject<Map<number, HTMLDivElement>>;
  cellRefs: MutableRefObject<Map<string, HTMLDivElement>>;
  handleCellPointerDown: (
    rungIdx: number,
    row: number,
    col: number,
    sym: GridCellSymbol | null,
    hasHWire: boolean,
  ) => void;
  handleCellPointerEnter: (rungIdx: number, row: number, col: number) => void;
  handleCellDoubleClick: (
    rungIdx: number,
    row: number,
    col: number,
    sym: GridCellSymbol | null,
    isOutCol: boolean,
  ) => void;
  addRowToRung: (rungIdx: number) => void;
  deleteRung: (rungIdx: number) => void;
}

export function LadderRungRow({
  rung,
  rungIdx,
  meta,
  readOnly,
  plcPoweredLive,
  plcMemory,
  showDeviceComments,
  deviceComments,
  isDirty,
  rungHasError,
  rungFlow,
  cursor,
  dragState,
  errorByCellKey,
  focusedErrorCellKey,
  focusedErrorPulseKey,
  isTutorHighlighted = false,
  searchMatchCellKeys,
  commentMatched,
  activeSearchMatch,
  canDeleteRung,
  rungBandRefs,
  cellRefs,
  handleCellPointerDown,
  handleCellPointerEnter,
  handleCellDoubleClick,
  addRowToRung,
  deleteRung,
}: LadderRungRowProps) {
              const isRetRung = meta.zoneKind === 'RET';
              const isStlHeaderRung = meta.zoneKind === 'STL_START';
              const isStlBodyRung = meta.zoneKind === 'STL_BODY';
              const isTrailingBlank = meta.isTrailingBlank;

              if (readOnly && isTrailingBlank) return null;


              const leftRailLive =
                plcPoweredLive &&
                !isDirty &&
                !isRetRung &&
                (!isStlBodyRung || rungFlow?.energizedJunctions[0]?.[0] === true);
              const rightRailLive = plcPoweredLive && !isDirty && !isRetRung;

              const bandStyle =
                meta.stlColor !== null
                  ? ({ '--stl-color': meta.stlColor } as CSSProperties)
                  : undefined;
              const commentCurrent =
                activeSearchMatch?.kind === 'COMMENT' &&
                activeSearchMatch.rungIdx === rungIdx;

              return (
                <div
                  key={rungIdx}
                  ref={(el) => {
                    if (el) rungBandRefs.current.set(rungIdx, el);
                    else rungBandRefs.current.delete(rungIdx);
                  }}
                  style={bandStyle}
                  className={[
                    'gx-rung-band',
                    isDirty ? 'is-dirty' : '',
                    rungHasError ? 'has-error' : '',
                    isTrailingBlank ? 'is-blank-tail' : '',
                    isStlHeaderRung ? 'is-stl-header' : '',
                    isStlBodyRung ? 'is-stl-member' : '',
                    meta.stlColor !== null ? 'has-stl-accent' : '',
                    isRetRung ? 'is-ret-rung' : '',
                    isTutorHighlighted ? 'is-tutor-rung-highlight' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {/* 僅當階梯具註解時嵌入精簡單行淡色註解列，不佔多餘高度 */}
                  {!isTrailingBlank && rung.comment && (
                    <div
                      className={`gx-inline-comment-row ${commentMatched ? 'is-search-match' : ''} ${commentCurrent ? 'is-search-current' : ''}`}
                    >
                      <div className="gx-gutter-comment-spacer" />
                      <div className={`gx-rail left ${leftRailLive ? 'is-live' : ''}`} />
                      <div className="gx-inline-comment">; {rung.comment}</div>
                      <div className={`gx-rail right ${rightRailLive ? 'is-live' : ''}`} />
                      {!readOnly && <div className="gx-row-actions-spacer" />}
                    </div>
                  )}

                  <div className="gx-rung-main">
                    {/* 左側連續 Gutter：比照 GX Works2 僅於第 0 列顯示行號（並聯子列留白）與 STL 色標 */}
                    <div className="gx-gutter" aria-hidden="true">
                      {Array.from({ length: rung.rows }, (_, r) => (
                        <div key={r} className={`gx-gutter-slot ${r === 0 ? 'is-head' : ''}`}>
                          {r === 0 && (
                            <>
                              <span className="gx-gutter-num">
                                {String(rungIdx).padStart(2, '0')}
                              </span>
                              {isStlHeaderRung && meta.stlState !== null && (
                                <span className="gx-gutter-stl-tag">{meta.stlState}</span>
                              )}
                              {isRetRung && <span className="gx-gutter-ret-tag">RET</span>}
                              {rungHasError ? (
                                <span className="gx-gutter-dot is-err" title="轉換錯誤" />
                              ) : isDirty ? (
                                <span className="gx-gutter-dot is-dirty" title="未轉換（按 F4）" />
                              ) : null}
                            </>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* 連續貫穿到底之左母線 */}
                    <div className={`gx-rail left ${leftRailLive ? 'is-live' : ''}`} />

                    {/* 12 欄（或自動擴欄）無縫點狀柵格矩陣，多詞元指令各詞佔 1 格 */}
                    <div
                      className="gx-grid-matrix"
                      style={{ gridTemplateColumns: `repeat(${rung.cols}, minmax(60px, 1fr))` }}
                    >
                      {isTrailingBlank && !readOnly && (
                        <div className="gx-blank-tail-ghost" aria-hidden="true">
                          <IconKeyboard size={12} /> 空白編輯列 · 直接輸入簡寫（x0、y0、t0 k10、stl s0、ret）或按 Ctrl+F 搜尋
                        </div>
                      )}

                      {Array.from({ length: rung.rows }, (_, r) => {
                        const outCol = rung.cols - 1;
                        const rowOutSym = rung.cells[r]?.[outCol] ?? null;
                        const rowOutTokens =
                          rowOutSym?.kind === 'OUTPUT'
                            ? getGridSymbolTokens(rowOutSym)
                            : null;
                        const rowOutSpan = rowOutTokens?.span ?? 1;
                        const rowOutStartCol = outCol - rowOutSpan + 1;
                        const canMergeRowOutput =
                          rowOutSym?.kind === 'OUTPUT' &&
                          rowOutSpan > 1 &&
                          rowOutStartCol >=
                            (r === 0 && rung.cells[0]?.[0]?.kind === 'STL' ? 2 : 0) &&
                          Array.from(
                            { length: rowOutSpan - 1 },
                            (_, k) => rung.cells[r]?.[rowOutStartCol + k] === null,
                          ).every(Boolean);

                        const rowHasMergedStl =
                          r === 0 &&
                          rung.cells[0]?.[0]?.kind === 'STL' &&
                          rung.cols >= 2 &&
                          rung.cells[0]?.[1] === null;

                        const renderedCells: ReactNode[] = [];

                        for (let c = 0; c < rung.cols; c += 1) {
                          if (rowHasMergedStl && c === 0) {
                            const stlSym = rung.cells[0]![0]!;
                            const stlTokens = getGridSymbolTokens(stlSym);
                            const isCursorHere =
                              !readOnly &&
                              cursor.rungIdx === rungIdx &&
                              cursor.row === 0 &&
                              (cursor.col === 0 || cursor.col === 1);
                            const stlErr =
                              errorByCellKey.get(`${rungIdx}:0:0`) ??
                              errorByCellKey.get(`${rungIdx}:0:1`);
                            const isFocusedError =
                              focusedErrorCellKey === `${rungIdx}:0:0` ||
                              focusedErrorCellKey === `${rungIdx}:0:1`;
                            const cellLive = rungFlow?.energizedCells[0]?.[0] === true;
                            const isMatch = searchMatchCellKeys.has(`${rungIdx}:0:0`);
                            const isCurrentMatch =
                              activeSearchMatch?.kind === 'SYMBOL' &&
                              activeSearchMatch.rungIdx === rungIdx &&
                              activeSearchMatch.row === 0 &&
                              activeSearchMatch.col === 0;

                            renderedCells.push(
                              <div
                                key={isFocusedError ? `0-0-stl-err-${focusedErrorPulseKey}` : '0-0-stl'}
                                ref={(el) => {
                                  const k0 = `${rungIdx}:0:0`;
                                  const k1 = `${rungIdx}:0:1`;
                                  if (el) {
                                    cellRefs.current.set(k0, el);
                                    cellRefs.current.set(k1, el);
                                  } else {
                                    cellRefs.current.delete(k0);
                                    cellRefs.current.delete(k1);
                                  }
                                }}
                                style={{ gridColumn: 'span 2' }}
                                className={[
                                  'gx-cell gx-multi-cell is-stl-span',
                                  isCursorHere ? 'is-cursor' : '',
                                  stlErr ? 'is-error' : '',
                                  isFocusedError ? 'is-error-focus' : '',
                                  cellLive ? 'is-energized' : '',
                                  isMatch ? 'is-search-match' : '',
                                  isCurrentMatch ? 'is-search-current' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={
                                  stlErr
                                    ? `${stlErr.code}: ${stlErr.message}`
                                    : `[STL ${stlTokens.tokens[1]}] 雙欄步進接點 · 雙擊編輯`
                                }
                                onPointerDown={() => {
                                  if (!readOnly) handleCellPointerDown(rungIdx, 0, 0, stlSym, false);
                                }}
                                onDoubleClick={() => {
                                  if (!readOnly) handleCellDoubleClick(rungIdx, 0, 0, stlSym, false);
                                }}
                              >
                                <div
                                  className={`gx-token-box span-2 is-stl-box ${cellLive ? 'is-live' : ''}`}
                                >
                                  <span className="gx-tok-cell is-mnemonic">
                                    <span className="gx-tok-text">{stlTokens.tokens[0]}</span>
                                  </span>
                                  <span className="gx-tok-cell is-operand">
                                    <span className="gx-tok-text">{stlTokens.tokens[1]}</span>
                                  </span>
                                </div>
                              </div>,
                            );
                            c += 1;
                            continue;
                          }

                          if (
                            canMergeRowOutput &&
                            c === rowOutStartCol &&
                            rowOutSym?.kind === 'OUTPUT' &&
                            rowOutTokens
                          ) {
                            const span = rowOutTokens.span;
                            const hasLeftVWire =
                              rowOutStartCol >= 1 &&
                              r < rung.rows - 1 &&
                              rung.vWires[r]?.[rowOutStartCol] === true;
                            const leftVLive =
                              rungFlow?.energizedVWires[r]?.[rowOutStartCol] === true;
                            const isCursorHere =
                              !readOnly &&
                              cursor.rungIdx === rungIdx &&
                              cursor.row === r &&
                              cursor.col >= rowOutStartCol &&
                              cursor.col <= outCol;
                            let spanErr: GridCompileError | undefined;
                            let isSpanFocusedError = false;
                            for (let k = rowOutStartCol; k <= outCol; k += 1) {
                              const cellKey = `${rungIdx}:${r}:${k}`;
                              if (focusedErrorCellKey === cellKey) {
                                isSpanFocusedError = true;
                              }
                              if (!spanErr) {
                                spanErr = errorByCellKey.get(cellKey);
                              }
                            }
                            const cellLive = rungFlow?.energizedCells[r]?.[outCol] === true;
                            const liveReadout = getOutputLiveReadout(rowOutSym.node, plcMemory);
                            const isMatch = searchMatchCellKeys.has(`${rungIdx}:${r}:${outCol}`);
                            const isCurrentMatch =
                              activeSearchMatch?.kind === 'SYMBOL' &&
                              activeSearchMatch.rungIdx === rungIdx &&
                              activeSearchMatch.row === r &&
                              activeSearchMatch.col === outCol;

                            renderedCells.push(
                              <div
                                key={
                                  isSpanFocusedError
                                    ? `${r}-${rowOutStartCol}-outspan-err-${focusedErrorPulseKey}`
                                    : `${r}-${rowOutStartCol}-outspan`
                                }
                                ref={(el) => {
                                  for (let k = rowOutStartCol; k <= outCol; k += 1) {
                                    const key = `${rungIdx}:${r}:${k}`;
                                    if (el) cellRefs.current.set(key, el);
                                    else cellRefs.current.delete(key);
                                  }
                                }}
                                style={{ gridColumn: `span ${span}` }}
                                className={[
                                  'gx-cell gx-multi-cell is-out-col',
                                  isCursorHere ? 'is-cursor' : '',
                                  spanErr ? 'is-error' : '',
                                  isSpanFocusedError ? 'is-error-focus' : '',
                                  cellLive ? 'is-energized' : '',
                                  isMatch ? 'is-search-match' : '',
                                  isCurrentMatch ? 'is-search-current' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={
                                  spanErr
                                    ? `${spanErr.code}: ${spanErr.message}`
                                    : `${rowOutTokens.tokens.join(' ')}（佔 ${span} 欄）· 雙擊編輯`
                                }
                                onPointerDown={() => {
                                  if (!readOnly) handleCellPointerDown(rungIdx, r, outCol, rowOutSym, false);
                                }}
                                onPointerEnter={() => {
                                  if (!readOnly) handleCellPointerEnter(rungIdx, r, outCol);
                                }}
                                onDoubleClick={() => {
                                  if (!readOnly) handleCellDoubleClick(rungIdx, r, outCol, rowOutSym, true);
                                }}
                              >
                                {hasLeftVWire && (
                                  <span
                                    className={`gx-vwire ${leftVLive ? 'is-live' : ''}`}
                                    aria-hidden="true"
                                  />
                                )}
                                <div
                                  className={`gx-token-box span-${span} ${cellLive ? 'is-live' : ''}`}
                                >
                                  {rowOutTokens.tokens.map((tok, tokIdx) => (
                                    <span
                                      key={tokIdx}
                                      className={`gx-tok-cell ${tokIdx === 0 ? 'is-mnemonic' : 'is-operand'}`}
                                    >
                                      <span className="gx-tok-text">{tok}</span>
                                      {tokIdx === 1 && liveReadout !== null && (
                                        <span className="gx-tok-live">{liveReadout}</span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                                {showDeviceComments &&
                                  rowOutTokens.tokens[1] &&
                                  deviceComments?.[rowOutTokens.tokens[1]] && (
                                    <span className="gx-dev-comment">
                                      {deviceComments[rowOutTokens.tokens[1]]}
                                    </span>
                                  )}
                              </div>,
                            );
                            c = outCol;
                            continue;
                          }

                          const sym = rung.cells[r]?.[c] ?? null;

                          // Phase 5.1：3 欄行內比較接點（[= D124 K0] / [D<> D10 D20]）跨欄方塊渲染
                          if (
                            sym?.kind === 'CONTACT' &&
                            sym.node.type === 'CONTACT_CMP'
                          ) {
                            const cmpSpan = getContactSpan(sym.node);
                            const cmpTokens = getGridSymbolTokens(sym);
                            const canMergeCmp =
                              cmpSpan > 1 &&
                              c + cmpSpan <= outCol &&
                              Array.from(
                                { length: cmpSpan - 1 },
                                (_, k) => rung.cells[r]?.[c + 1 + k] === null,
                              ).every(Boolean);
                            if (canMergeCmp) {
                              const hasLeftVWire =
                                c >= 1 &&
                                r < rung.rows - 1 &&
                                rung.vWires[r]?.[c] === true;
                              const leftVLive =
                                rungFlow?.energizedVWires[r]?.[c] === true;
                              const isCursorHere =
                                !readOnly &&
                                cursor.rungIdx === rungIdx &&
                                cursor.row === r &&
                                cursor.col >= c &&
                                cursor.col < c + cmpSpan;
                              let spanErr: GridCompileError | undefined;
                              let isSpanFocusedError = false;
                              for (let k = c; k < c + cmpSpan; k += 1) {
                                const key = `${rungIdx}:${r}:${k}`;
                                if (focusedErrorCellKey === key) isSpanFocusedError = true;
                                if (!spanErr) spanErr = errorByCellKey.get(key);
                              }
                              const cellLive = rungFlow?.energizedCells[r]?.[c] === true;
                              const isMatch = searchMatchCellKeys.has(`${rungIdx}:${r}:${c}`);
                              const isCurrentMatch =
                                activeSearchMatch?.kind === 'SYMBOL' &&
                                activeSearchMatch.rungIdx === rungIdx &&
                                activeSearchMatch.row === r &&
                                activeSearchMatch.col === c;
                              renderedCells.push(
                                <div
                                  key={
                                    isSpanFocusedError
                                      ? `${r}-${c}-cmpspan-err-${focusedErrorPulseKey}`
                                      : `${r}-${c}-cmpspan`
                                  }
                                  ref={(el) => {
                                    for (let k = c; k < c + cmpSpan; k += 1) {
                                      const key = `${rungIdx}:${r}:${k}`;
                                      if (el) cellRefs.current.set(key, el);
                                      else cellRefs.current.delete(key);
                                    }
                                  }}
                                  style={{ gridColumn: `span ${cmpSpan}` }}
                                  className={[
                                    'gx-cell gx-multi-cell is-cmp-span',
                                    isCursorHere ? 'is-cursor' : '',
                                    spanErr ? 'is-error' : '',
                                    isSpanFocusedError ? 'is-error-focus' : '',
                                    cellLive ? 'is-energized' : '',
                                    isMatch ? 'is-search-match' : '',
                                    isCurrentMatch ? 'is-search-current' : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' ')}
                                  title={
                                    spanErr
                                      ? `${spanErr.code}: ${spanErr.message}`
                                      : `${cmpTokens.tokens.join(' ')}（比較接點，佔 ${cmpSpan} 欄）· 雙擊編輯`
                                  }
                                  onPointerDown={() => {
                                    if (!readOnly) handleCellPointerDown(rungIdx, r, c, sym, false);
                                  }}
                                  onPointerEnter={() => {
                                    if (!readOnly) handleCellPointerEnter(rungIdx, r, c);
                                  }}
                                  onDoubleClick={() => {
                                    if (!readOnly) handleCellDoubleClick(rungIdx, r, c, sym, false);
                                  }}
                                >
                                  {hasLeftVWire && (
                                    <span
                                      className={`gx-vwire ${leftVLive ? 'is-live' : ''}`}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <div
                                    className={`gx-token-box span-${cmpSpan} is-cmp-contact ${cellLive ? 'is-live' : ''}`}
                                  >
                                    {cmpTokens.tokens.map((tok, tokIdx) => (
                                      <span
                                        key={tokIdx}
                                        className={`gx-tok-cell ${tokIdx === 0 ? 'is-mnemonic' : 'is-operand'}`}
                                      >
                                        <span className="gx-tok-text">{tok}</span>
                                      </span>
                                    ))}
                                  </div>
                                </div>,
                              );
                              c += cmpSpan - 1;
                              continue;
                            }
                          }

                          const hasHWire = rung.hWires[r]?.[c] === true;
                          const hasVWire =
                            c >= 1 && r < rung.rows - 1 && rung.vWires[r]?.[c] === true;
                          const isOutCol = c === outCol;
                          const isCursor =
                            !readOnly &&
                            cursor.rungIdx === rungIdx &&
                            cursor.row === r &&
                            cursor.col === c;
                          const cellKey = `${rungIdx}:${r}:${c}`;
                          const cellError = errorByCellKey.get(cellKey);
                          const isFocusedError = focusedErrorCellKey === cellKey;

                          const hLive = rungFlow?.energizedHWires[r]?.[c] === true;
                          const vLive = rungFlow?.energizedVWires[r]?.[c] === true;
                          const cellLive = rungFlow?.energizedCells[r]?.[c] === true;
                          const leftJLive = rungFlow?.energizedJunctions[r]?.[c] === true;
                          const isMatch = searchMatchCellKeys.has(`${rungIdx}:${r}:${c}`);
                          const isCurrentMatch =
                            activeSearchMatch?.kind === 'SYMBOL' &&
                            activeSearchMatch.rungIdx === rungIdx &&
                            activeSearchMatch.row === r &&
                            activeSearchMatch.col === c;

                          const inBranchPreview =
                            !readOnly &&
                            dragState !== null &&
                            dragState.kind === 'BRANCH' &&
                            dragState.rungIdx === rungIdx &&
                            (dragState.curRow !== dragState.startRow ||
                              dragState.curCol !== dragState.startCol) &&
                            r >= Math.min(dragState.startRow, dragState.curRow) &&
                            r <= Math.max(dragState.startRow, dragState.curRow) &&
                            c >= Math.min(dragState.startCol, dragState.curCol) &&
                            c <= Math.max(dragState.startCol, dragState.curCol);

                          renderedCells.push(
                            <div
                              key={
                                isFocusedError
                                  ? `${r}-${c}-err-${focusedErrorPulseKey}`
                                  : `${r}-${c}`
                              }
                              ref={(el) => {
                                const key = `${rungIdx}:${r}:${c}`;
                                if (el) cellRefs.current.set(key, el);
                                else cellRefs.current.delete(key);
                              }}
                              className={[
                                'gx-cell',
                                isOutCol ? 'is-out-col' : '',
                                isCursor ? 'is-cursor' : '',
                                cellError ? 'is-error' : '',
                                isFocusedError ? 'is-error-focus' : '',
                                cellLive ? 'is-energized' : '',
                                inBranchPreview ? 'is-branch-preview' : '',
                                isMatch ? 'is-search-match' : '',
                                isCurrentMatch ? 'is-search-current' : '',
                              ]
                                .filter(Boolean)
                                .join(' ')}
                              title={
                                cellError
                                  ? `${cellError.code}: ${cellError.message}`
                                  : readOnly
                                    ? `R${rungIdx} (${r}, 欄 ${c + 1})`
                                    : `R${rungIdx} (${r}, 欄 ${c + 1}) · 直接鍵盤打字（如 x0 / y0 / t0 k10）或雙擊編輯`
                              }
                              onPointerDown={() => {
                                if (!readOnly) handleCellPointerDown(rungIdx, r, c, sym, hasHWire);
                              }}
                              onPointerEnter={() => {
                                if (!readOnly) handleCellPointerEnter(rungIdx, r, c);
                              }}
                              onDoubleClick={() => {
                                if (!readOnly) handleCellDoubleClick(rungIdx, r, c, sym, isOutCol);
                              }}
                            >
                              {hasVWire && (
                                <span
                                  className={`gx-vwire ${vLive ? 'is-live' : ''}`}
                                  aria-hidden="true"
                                />
                              )}

                              {sym === null && hasHWire && (
                                <span
                                  className={`gx-hwire ${hLive ? 'is-live' : ''}`}
                                  aria-hidden="true"
                                />
                              )}

                              {sym?.kind === 'STL' && (
                                <div className={`gx-stl-cell ${cellLive ? 'is-live' : ''}`}>
                                  <span className="gx-stl-tag">STL</span>
                                  <span className="gx-stl-op">{sym.operand}</span>
                                </div>
                              )}

                              {sym?.kind === 'RET' && (
                                <div className="gx-ret-cell">
                                  <span>[ RET ]</span>
                                </div>
                              )}

                              {sym?.kind === 'CONTACT' && (() => {
                                const g = contactGraphic(sym.node);
                                const comment =
                                  showDeviceComments &&
                                  sym.node.type !== 'INV' &&
                                  sym.node.type !== 'CONTACT_CMP'
                                    ? deviceComments?.[sym.node.operand]
                                    : undefined;
                                return (
                                  <>
                                    <div className={`gx-contact ${cellLive ? 'is-live' : ''}`}>
                                      <span
                                        className={`gx-lead left ${leftJLive ? 'is-live' : ''}`}
                                      />
                                      <div className="gx-contact-core">
                                        <span className="gx-op">{g.top}</span>
                                        <span className="gx-sym">{g.sym}</span>
                                      </div>
                                      <span
                                        className={`gx-lead right ${cellLive ? 'is-live' : ''}`}
                                      />
                                    </div>
                                    {comment && <span className="gx-dev-comment">{comment}</span>}
                                  </>
                                );
                              })()}

                              {sym?.kind === 'OUTPUT' && (() => {
                                const tokMeta = getGridSymbolTokens(sym);
                                const liveReadout = getOutputLiveReadout(sym.node, plcMemory);
                                const comment =
                                  showDeviceComments && sym.node.type === 'COIL_OUT'
                                    ? deviceComments?.[sym.node.operand]
                                    : undefined;
                                return sym.node.type === 'COIL_OUT' ? (
                                  <>
                                    <div className={`gx-coil-single ${cellLive ? 'is-live' : ''}`}>
                                      <span className={`gx-lead left ${leftJLive ? 'is-live' : ''}`} />
                                      <span className="gx-coil-oval">({sym.node.operand})</span>
                                      <span className={`gx-lead right ${cellLive ? 'is-live' : ''}`} />
                                    </div>
                                    {comment && <span className="gx-dev-comment">{comment}</span>}
                                  </>
                                ) : (
                                  <div className={`gx-output ${cellLive ? 'is-live' : ''}`}>
                                    <span className="gx-out-main">
                                      [{tokMeta.tokens.join(' ')}]
                                    </span>
                                    {liveReadout !== null && (
                                      <span className="gx-out-sub">{liveReadout}</span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>,
                          );
                        }

                        return renderedCells;
                      })}
                    </div>

                    {/* 連續貫穿到底之右母線 */}
                    <div className={`gx-rail right ${rightRailLive ? 'is-live' : ''}`} />

                    {/* 輸出欄右外緣專屬預留邊距：懸停浮現 +列 / × 微按鈕，絕不遮擋輸出方塊文字 */}
                    {!readOnly && (
                      <div className="gx-row-actions">
                        <button
                          type="button"
                          className="gx-micro-btn"
                          onClick={() => addRowToRung(rungIdx)}
                          title="於此階梯底部補 1 列"
                          aria-label={`階梯 R${rungIdx} 補列`}
                        >
                          +列
                        </button>
                        {canDeleteRung && !isTrailingBlank && (
                          <button
                            type="button"
                            className="gx-micro-btn is-del"
                            onClick={() => deleteRung(rungIdx)}
                            title="刪除此階梯"
                            aria-label={`刪除階梯 R${rungIdx}`}
                          >
                            <IconX size={11} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
}

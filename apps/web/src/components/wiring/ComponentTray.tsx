import { IconCheck, IconChevronDown, IconChevronUp, IconPlus } from '@tabler/icons-react';
import type {
  PlacedComponentState,
  Q1ComponentCatalogItem,
  WiringComponentId,
} from '../../store/wiringCatalog.js';
import { MiniContactIconSvg } from '../ElectricalSymbols.js';

interface ComponentTrayProps {
  items: ReadonlyArray<Q1ComponentCatalogItem>;
  placedComponents: PlacedComponentState[];
  placedById: Map<WiringComponentId, PlacedComponentState>;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onPlaceComponent: (
    id: WiringComponentId,
    pos?: { x: number; y: number },
    contactType?: 'NO' | 'NC',
  ) => void;
}

export function ComponentTray({
  items,
  placedComponents,
  placedById,
  collapsed,
  onToggleCollapsed,
  onPlaceComponent,
}: ComponentTrayProps) {
  const inputTrayItems = items.filter((i) => i.zone === 'input');
  const outputTrayItems = items.filter((i) => i.zone === 'output');

  return (
    <div
      className={`comp-tray is-enlarged ${collapsed ? 'is-collapsed' : ''}`}
      role="region"
      aria-label="現場電氣符號託盤"
    >
      <div className="comp-tray-topbar">
        <span className="comp-tray-topbar-title">
          現場元件庫（{placedComponents.length}/{items.length} 已放置）
        </span>
        <button
          type="button"
          className="comp-tray-toggle-btn"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
        >
          {collapsed ? (
            <>
              <IconChevronDown size={14} /> 展開元件庫
            </>
          ) : (
            <>
              <IconChevronUp size={14} /> 收合元件庫
            </>
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="comp-tray-body">
          <div className="comp-tray-group">
            <span className="comp-tray-label">輸入元件（自選 a / b）</span>
            <div className="comp-tray-pills">
              {inputTrayItems.map((item) => {
                const placed = placedById.get(item.id);
                if (
                  item.kind === 'PB' ||
                  item.kind === 'TH' ||
                  item.kind === 'EMS' ||
                  item.kind === 'LIMIT_SW'
                ) {
                  const miniKind = item.kind;
                  return (
                    <div
                      key={item.id}
                      className={`comp-pair-chip ${placed ? 'is-placed' : ''}`}
                    >
                      <span className="comp-pair-name">{item.shortLabel}</span>
                      {(['NO', 'NC'] as const).map((cType) => {
                        const isThisActive = placed?.contactType === cType;
                        return (
                          <button
                            key={cType}
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/laddernet-comp', item.id);
                              e.dataTransfer.setData('application/laddernet-contact', cType);
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            onClick={() => onPlaceComponent(item.id, undefined, cType)}
                            className={`comp-ab-btn ${isThisActive ? 'is-selected' : ''}`}
                            title={`${item.shortLabel} ${cType === 'NO' ? '常開 a 接點' : '常閉 b 接點'}（點擊或拖曳至畫布）`}
                          >
                            <MiniContactIconSvg kind={miniKind} contactType={cType} />
                            <span>{cType === 'NO' ? 'a' : 'b'}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                }
                return (
                  <button
                    key={item.id}
                    type="button"
                    draggable={!placed}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/laddernet-comp', item.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onPlaceComponent(item.id)}
                    disabled={placed !== undefined}
                    className={`comp-pill zone-in ${item.kind === 'SR_CONTACT' ? 'is-sr-remote-chip' : ''} ${placed ? 'is-placed' : ''}`}
                    title={
                      placed
                        ? `${item.title} 已放置於畫布`
                        : item.kind === 'SR_CONTACT'
                          ? `${item.title}（XPS-AF 遠端接點符號，可拖放或點左側 EMO IN 箭頭快速擺放）`
                          : `拖曳或點擊放置 ${item.title}`
                    }
                  >
                    {placed ? <IconCheck size={13} /> : <IconPlus size={13} />}
                    <strong>{item.shortLabel}</strong>
                    {item.kind === 'SR_CONTACT' && <small className="sr-remote-tag">XPS-AF遠端</small>}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="comp-tray-group">
            <span className="comp-tray-label">輸出元件</span>
            <div className="comp-tray-pills">
              {outputTrayItems.map((item) => {
                const placed = placedById.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    draggable={!placed}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/laddernet-comp', item.id);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => onPlaceComponent(item.id)}
                    disabled={placed}
                    className={`comp-pill zone-out ${item.kind === 'MC_AUX' ? 'is-aux-chip' : ''} ${item.kind === 'SR_CONTACT' ? 'is-sr-remote-chip' : ''} ${placed ? 'is-placed' : ''}`}
                    title={
                      placed
                        ? `${item.title} 已放置於畫布`
                        : item.kind === 'SR_CONTACT'
                          ? `${item.title}（XPS-AF 遠端接點符號，可拖放或點左側 MC OUT 箭頭快速擺放）`
                          : `拖曳或點擊放置 ${item.title}`
                    }
                  >
                    {placed ? <IconCheck size={13} /> : <IconPlus size={13} />}
                    <strong>{item.shortLabel}</strong>
                    {item.kind === 'SR_CONTACT' && <small className="sr-remote-tag">XPS-AF遠端</small>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

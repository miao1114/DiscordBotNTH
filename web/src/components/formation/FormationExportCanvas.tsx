"use client";

import React, { forwardRef } from "react";
import { toPng } from "html-to-image";
import { SECTS, TEAM_RULES } from "@shared/constants";
import { FormationDivisionConfig } from "@shared/divisionConfig";
import { normalizeToVanSkill } from "@shared/validation";
import { EventDetailDto, PlacedSlotState, PoolPlayerView } from "./types";

export const EXPORT_CANVAS_WIDTH = 1480;

interface FormationExportCanvasProps {
  event: EventDetailDto;
  guildName: string;
  layout: FormationDivisionConfig[];
  slots: PlacedSlotState[];
  reserveList: PoolPlayerView[];
  totalRegistered: number;
  globalNotes: string;
  showReserveColumn: boolean;
}

function formatVnDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

async function waitForImagesAndFonts(container: HTMLElement): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const imgs = Array.from(container.querySelectorAll("img"));
  await Promise.all(
    imgs.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
        });
      }
      if (img.naturalWidth > 0 && typeof img.decode === "function") {
        await img.decode().catch(() => undefined);
      }
    })
  );
}

export async function renderFormationCanvasToPng(
  container: HTMLElement
): Promise<string> {
  await waitForImagesAndFonts(container);
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

  const width = Math.ceil(container.offsetWidth || EXPORT_CANVAS_WIDTH);
  const height = Math.ceil(container.offsetHeight || container.scrollHeight);
  if (height <= 0) {
    throw new Error("Kích thước canvas xuất ảnh không hợp lệ (height <= 0).");
  }

  const captureOptions = {
    width,
    height,
    pixelRatio: 2,
    cacheBust: false,
    backgroundColor: "#0c0f18",
    style: {
      position: "static",
      left: "0",
      top: "0",
      margin: "0",
      transform: "none",
    },
    onCloneNode: (original: HTMLElement | SVGElement, copy: HTMLElement | SVGElement) => {
      if (
        original instanceof HTMLElement &&
        copy instanceof HTMLElement &&
        original.dataset.exportNowrap === "1"
      ) {
        copy.style.width = "auto";
        copy.style.inlineSize = "auto";
        copy.style.maxWidth = "none";
        copy.style.whiteSpace = "nowrap";
        copy.style.flexShrink = "0";
      }
    },
  };

  let dataUrl: string;
  try {
    dataUrl = await toPng(container, captureOptions);
  } catch (err) {
    console.warn("toPng failed with fonts, retrying with skipFonts: true", err);
    dataUrl = await toPng(container, { ...captureOptions, skipFonts: true });
  }

  if (!dataUrl.startsWith("data:image/png")) {
    throw new Error("Dữ liệu ảnh PNG trả về không hợp lệ.");
  }

  return dataUrl;
}

const FormationExportCanvas = forwardRef<HTMLDivElement, FormationExportCanvasProps>(
  function FormationExportCanvas(
    {
      event,
      guildName,
      layout,
      slots,
      reserveList,
      totalRegistered,
      globalNotes,
      showReserveColumn,
    },
    ref
  ) {
    const slotMap = new Map<string, PlacedSlotState>();
    for (const s of slots) {
      slotMap.set(`${s.divisionIndex}:${s.teamIndex}:${s.slotIndex}`, s);
    }

    const activeLayout = layout.filter((d) => d.teams.length > 0);
    const totalTeams = activeLayout.reduce((sum, d) => sum + d.teams.length, 0);
    const isBc = event.event_type === "BANG_CHIEN";
    const hasReserveOver60 = reserveList.some((p) => !p.isMainRoster);
    const titleFontSize = event.title.length > 44 ? 20 : 22;

    return (
      <div
        ref={ref}
        style={{
          position: "relative",
          width: EXPORT_CANVAS_WIDTH,
          boxSizing: "border-box",
          backgroundColor: "#0c0f18",
          color: "#f3f4f6",
          padding: 24,
          fontFamily:
            'var(--font-be-vietnam-pro), "Be Vietnam Pro", system-ui, -apple-system, sans-serif',
          letterSpacing: "normal",
          lineHeight: 1.4,
        }}
      >
        {/* Header gọn, không rớt dòng */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 20,
            borderBottom: "2px solid #272e45",
            paddingBottom: 14,
            marginBottom: 18,
          }}
        >
          <div style={{ flex: "1 1 0%", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <span
                data-export-nowrap="1"
                style={{
                  backgroundColor: isBc ? "#9f1239" : "#b45309",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 700,
                  padding: "3px 10px",
                  borderRadius: 6,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  lineHeight: 1.3,
                }}
              >
                {isBc ? "BANG CHIẾN" : "SCRIM"}
              </span>
              <span
                data-export-nowrap="1"
                style={{
                  fontSize: 14,
                  color: "#9ca3af",
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                  lineHeight: 1.3,
                }}
              >
                {guildName}
              </span>
            </div>
            <div
              style={{
                fontSize: titleFontSize,
                fontWeight: 700,
                color: "#ffffff",
                marginTop: 6,
                lineHeight: 1.3,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {event.title}
            </div>
          </div>

          <div
            style={{
              flexShrink: 0,
              textAlign: "right",
              fontSize: 13,
              color: "#cbd5e1",
              lineHeight: 1.4,
            }}
          >
            <div data-export-nowrap="1" style={{ whiteSpace: "nowrap" }}>
              Giờ đánh:{" "}
              <strong style={{ color: "#ffffff" }}>
                {formatVnDateTime(event.start_time)}
              </strong>
            </div>
            <div data-export-nowrap="1" style={{ marginTop: 4, whiteSpace: "nowrap" }}>
              Bố cục:{" "}
              <strong style={{ color: "#ffffff" }}>
                {activeLayout.length} Đoàn • {totalTeams} Team
              </strong>{" "}
              | Đã xếp:{" "}
              <strong style={{ color: "#34d399" }}>
                {slots.length}/{totalRegistered}
              </strong>
            </div>
          </div>
        </div>

        {/* Thân bảng 2 vùng: Trái flex-1 (Đoàn/Team), Phải 260px (Cột DỰ BỊ) */}
        <div style={{ display: "flex", alignItems: "stretch", gap: 16 }}>
          <div style={{ flex: "1 1 0%", minWidth: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {activeLayout.map((division) => {
                const colCount = Math.min(3, Math.max(2, division.teams.length));

                return (
                  <div
                    key={`${division.divisionIndex}-${division.divisionKey}`}
                    style={{
                      border: "1px solid #262d42",
                      borderRadius: 10,
                      backgroundColor: "#111524",
                      overflow: "hidden",
                    }}
                  >
                    {/* Banner tiêu đề Đoàn */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 16,
                        backgroundColor: "#192036",
                        borderBottom: "1px solid #262d42",
                        padding: "8px 14px",
                      }}
                    >
                      <div
                        data-export-nowrap="1"
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          color: "#e2e8f0",
                          whiteSpace: "nowrap",
                          flexShrink: 0,
                          lineHeight: 1.3,
                        }}
                      >
                        Đoàn {division.divisionIndex}: {division.name}
                      </div>
                    </div>

                    {/* Lưới các Team */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                        gap: 12,
                        padding: 12,
                      }}
                    >
                      {division.teams.map((team) => {
                        const teamCount = slots.filter(
                          (s) =>
                            s.divisionIndex === division.divisionIndex &&
                            s.teamIndex === team.teamIndex
                        ).length;

                        return (
                          <div
                            key={team.teamIndex}
                            style={{
                              border: "1px solid #262d42",
                              borderRadius: 8,
                              backgroundColor: "#0c0f18",
                              overflow: "hidden",
                              minWidth: 0,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 8,
                                backgroundColor: "#161b2c",
                                borderBottom: "1px solid #262d42",
                                padding: "6px 10px",
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#ffffff",
                                lineHeight: 1.3,
                              }}
                            >
                              <span
                                data-export-nowrap="1"
                                style={{ whiteSpace: "nowrap" }}
                              >
                                {team.name}
                              </span>
                              <span
                                data-export-nowrap="1"
                                style={{
                                  fontSize: 12,
                                  color: "#94a3b8",
                                  whiteSpace: "nowrap",
                                  flexShrink: 0,
                                }}
                              >
                                {teamCount}/{TEAM_RULES.TEAM_SIZE}
                              </span>
                            </div>

                            <div>
                              {[1, 2, 3, 4, 5, 6].map((slotIdx) => {
                                const placed = slotMap.get(
                                  `${division.divisionIndex}:${team.teamIndex}:${slotIdx}`
                                );
                                if (!placed) {
                                  return (
                                    <div
                                      key={slotIdx}
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        height: 36,
                                        padding: "0 10px",
                                        borderBottom:
                                          slotIdx < 6 ? "1px solid #1b2134" : "none",
                                        fontSize: 12,
                                        color: "#475569",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      #{slotIdx} — Trống
                                    </div>
                                  );
                                }

                                const sect = SECTS[placed.sectCode];
                                const skillType = normalizeToVanSkill(placed.assignedSkill);
                                const shortSkill =
                                  skillType === "LUU_PHONG"
                                    ? "Lưu Phong"
                                    : skillType === "TRUONG_CA_DIEP_VU"
                                      ? "Trường Ca"
                                      : null;

                                return (
                                  <div
                                    key={slotIdx}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: 8,
                                      minWidth: 0,
                                      height: 36,
                                      padding: "0 10px",
                                      borderLeft: `4px solid ${sect.colorHex}`,
                                      borderBottom:
                                        slotIdx < 6 ? "1px solid #1b2134" : "none",
                                      backgroundColor: "#111625",
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 8,
                                        minWidth: 0,
                                        flex: "1 1 0%",
                                      }}
                                    >
                                      <img
                                        src={`/icons/${sect.iconFile}`}
                                        alt={sect.shortName}
                                        width={20}
                                        height={20}
                                        loading="eager"
                                        decoding="sync"
                                        style={{ objectFit: "contain", flexShrink: 0 }}
                                      />
                                      <span
                                        style={{
                                          display: "block",
                                          flex: "1 1 0%",
                                          minWidth: 0,
                                          fontSize: 13,
                                          fontWeight: 500,
                                          color: "#f1f5f9",
                                          whiteSpace: "nowrap",
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                          lineHeight: 1.3,
                                        }}
                                      >
                                        {placed.ingameName}
                                      </span>
                                    </div>

                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 6,
                                        flexShrink: 0,
                                      }}
                                    >
                                      {placed.isGuest && (
                                        <span
                                          data-export-nowrap="1"
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            color: "#67e8f9",
                                            backgroundColor: "#0e749044",
                                            padding: "2px 8px",
                                            borderRadius: 4,
                                            whiteSpace: "nowrap",
                                            flexShrink: 0,
                                            lineHeight: 1.2,
                                          }}
                                        >
                                          [Scrim]
                                        </span>
                                      )}
                                      {placed.isTeamLead && (
                                        <span
                                          data-export-nowrap="1"
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            color: "#fcd34d",
                                            whiteSpace: "nowrap",
                                            flexShrink: 0,
                                            lineHeight: 1.2,
                                          }}
                                        >
                                          (Lead)
                                        </span>
                                      )}
                                      {shortSkill && (
                                        <span
                                          data-export-nowrap="1"
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 600,
                                            color: "#f9a8d4",
                                            backgroundColor: "#83184344",
                                            padding: "2px 8px",
                                            borderRadius: 4,
                                            whiteSpace: "nowrap",
                                            flexShrink: 0,
                                            lineHeight: 1.2,
                                          }}
                                        >
                                          {shortSkill}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Cột DỰ BỊ riêng bên phải */}
          {showReserveColumn && (
            <div
              style={{
                width: 260,
                flex: "0 0 260px",
                flexShrink: 0,
                border: "1px solid #3f2f18",
                borderRadius: 10,
                backgroundColor: "#14131c",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  backgroundColor: "#2a2012",
                  borderBottom: "1px solid #3f2f18",
                  padding: "9px 12px",
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#fcd34d",
                  lineHeight: 1.3,
                }}
              >
                <span data-export-nowrap="1" style={{ whiteSpace: "nowrap" }}>
                  DỰ BỊ ({reserveList.length})
                </span>
                {hasReserveOver60 && (
                  <span
                    data-export-nowrap="1"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#fde68a",
                      backgroundColor: "#78350f66",
                      border: "1px solid #b4530988",
                      padding: "2px 6px",
                      borderRadius: 4,
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      lineHeight: 1.2,
                    }}
                  >
                    #61+
                  </span>
                )}
              </div>

              <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                {reserveList.length === 0 ? (
                  <div style={{ fontSize: 12, color: "#64748b", padding: 8 }}>
                    Không có người dự bị.
                  </div>
                ) : (
                  reserveList.map((player, idx) => {
                    const sect = SECTS[player.sectCode];
                    return (
                      <div
                        key={player.discordId}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                          minWidth: 0,
                          minHeight: 34,
                          padding: "5px 8px",
                          borderRadius: 6,
                          borderLeft: `3px solid ${sect.colorHex}`,
                          backgroundColor: "#0e111a",
                          fontSize: 12,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                            minWidth: 0,
                            flex: "1 1 0%",
                          }}
                        >
                          <span
                            style={{
                              color: "#64748b",
                              fontSize: 11,
                              width: 18,
                              flexShrink: 0,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {idx + 1}.
                          </span>
                          <img
                            src={`/icons/${sect.iconFile}`}
                            alt={sect.shortName}
                            width={17}
                            height={17}
                            loading="eager"
                            decoding="sync"
                            style={{ objectFit: "contain", flexShrink: 0 }}
                          />
                          <span
                            style={{
                              display: "block",
                              flex: "1 1 0%",
                              minWidth: 0,
                              fontWeight: 500,
                              color: "#f1f5f9",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              lineHeight: 1.3,
                            }}
                          >
                            {player.ingameName}
                          </span>
                        </div>

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                            flexShrink: 0,
                            whiteSpace: "nowrap",
                          }}
                        >
                          <span
                            data-export-nowrap="1"
                            style={{
                              fontSize: 11,
                              color: sect.colorHex,
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                            }}
                          >
                            {sect.shortName}
                          </span>
                          {!player.isMainRoster && (
                            <span
                              data-export-nowrap="1"
                              style={{
                                fontSize: 10,
                                color: "#fcd34d",
                                backgroundColor: "#78350f55",
                                padding: "2px 5px",
                                borderRadius: 4,
                                fontWeight: 700,
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                                lineHeight: 1.2,
                              }}
                            >
                              #61+
                            </span>
                          )}
                          {player.isGuest && (
                            <span
                              data-export-nowrap="1"
                              style={{
                                fontSize: 10,
                                color: "#67e8f9",
                                fontWeight: 700,
                                whiteSpace: "nowrap",
                                flexShrink: 0,
                              }}
                            >
                              [Scrim]
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Ghi chú chung */}
        {globalNotes.trim().length > 0 && (
          <div
            style={{
              marginTop: 16,
              border: "1px solid #262d42",
              borderRadius: 8,
              backgroundColor: "#131828",
              padding: "10px 14px",
              fontSize: 13,
              color: "#e2e8f0",
              lineHeight: 1.4,
            }}
          >
            <strong style={{ color: "#93c5fd" }}>Ghi chú chung:</strong> {globalNotes.trim()}
          </div>
        )}
      </div>
    );
  }
);

export default FormationExportCanvas;

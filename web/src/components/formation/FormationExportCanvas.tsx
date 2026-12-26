"use client";

import React, { forwardRef } from "react";
import { toPng } from "html-to-image";
import {
  SECTS,
  TEAM_RULES,
  getSkillDisplay,
  normalizeSlotNote,
} from "@shared/constants";
import { FormationDivisionConfig, getDivisionMode } from "@shared/divisionConfig";
import { EventDetailDto, PlacedSlotState, PoolPlayerView } from "./types";

export const EXPORT_CANVAS_WIDTH = 1600;

export function getDivisionGridColumns(teamCount: number): number {
  if (teamCount === 3 || teamCount >= 5) return 3;
  return 2;
}

export function getExportCanvasWidth(
  layout: readonly FormationDivisionConfig[]
): number {
  const hasThreeColDivision = layout.some(
    (d) => d.teams.length > 0 && getDivisionGridColumns(d.teams.length) === 3
  );
  return hasThreeColDivision ? 1640 : 1560;
}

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
    backgroundColor: "#1E293B",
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
        if (!original.style.maxWidth) {
          copy.style.maxWidth = "none";
        }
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
    const canvasWidth = getExportCanvasWidth(layout);
    const totalTeams = activeLayout.reduce((sum, d) => sum + d.teams.length, 0);
    const isBc = event.event_type === "BANG_CHIEN";
    const hasReserveOver60 = reserveList.some((p) => !p.isMainRoster);
    const titleFontSize = event.title.length > 44 ? 20 : 22;

    return (
      <div
        ref={ref}
        style={{
          position: "relative",
          width: canvasWidth,
          boxSizing: "border-box",
          backgroundColor: "#1E293B",
          border: "2px solid #64748B",
          boxShadow: "inset 0 0 0 1px rgba(148, 163, 184, 0.25)",
          borderRadius: 12,
          color: "#F8FAFC",
          padding: 24,
          fontFamily:
            '"Be Vietnam Pro", var(--font-be-vietnam-pro), system-ui, -apple-system, sans-serif',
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
            borderBottom: "2px solid #475569",
            paddingBottom: 14,
            marginBottom: 18,
          }}
        >
          <div style={{ flex: "1 1 0%", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <span
                data-export-nowrap="1"
                style={{
                  backgroundColor: isBc ? "#BE123C" : "#D97706",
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
                  color: "#CBD5E1",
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
                color: "#FFFFFF",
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
              color: "#E2E8F0",
              lineHeight: 1.4,
            }}
          >
            <div data-export-nowrap="1" style={{ whiteSpace: "nowrap" }}>
              Giờ đánh:{" "}
              <strong style={{ color: "#FFFFFF" }}>
                {formatVnDateTime(event.start_time)}
              </strong>
            </div>
            <div data-export-nowrap="1" style={{ marginTop: 4, whiteSpace: "nowrap" }}>
              Bố cục:{" "}
              <strong style={{ color: "#FFFFFF" }}>
                {activeLayout.length} Đoàn • {totalTeams} Team
              </strong>{" "}
              | Đã xếp:{" "}
              <strong style={{ color: "#6EE7B7" }}>
                {slots.length}/{totalRegistered}
              </strong>
            </div>
          </div>
        </div>

        {/* Thân bảng 2 vùng: Trái flex-1 (Đoàn/Team), Phải 268px (Cột DỰ BỊ) */}
        <div style={{ display: "flex", alignItems: "stretch", gap: 16 }}>
          <div style={{ flex: "1 1 0%", minWidth: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {activeLayout.map((division) => {
                const colCount = getDivisionGridColumns(division.teams.length);
                const divMode = getDivisionMode(division);

                return (
                  <div
                    key={`${division.divisionIndex}-${division.divisionKey}`}
                    style={{
                      border: "1px solid #475569",
                      borderRadius: 10,
                      backgroundColor: "#243247",
                      overflow: "hidden",
                    }}
                  >
                    {/* Banner tiêu đề Đoàn */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        backgroundColor: "#2D3D56",
                        borderBottom: "1px solid #475569",
                        padding: "8px 14px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          minWidth: 0,
                        }}
                      >
                        <div
                          data-export-nowrap="1"
                          style={{
                            fontSize: 15,
                            fontWeight: 700,
                            color: "#F8FAFC",
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                            lineHeight: 1.3,
                          }}
                        >
                          Đoàn {division.divisionIndex}: {division.name}
                        </div>
                        <span
                          data-export-nowrap="1"
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: 5,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                            lineHeight: 1.2,
                            color: divMode === "TOWER" ? "#FDE68A" : "#BAE6FD",
                            backgroundColor:
                              divMode === "TOWER"
                                ? "rgba(245, 158, 11, 0.24)"
                                : "rgba(56, 189, 248, 0.22)",
                            border: `1px solid ${
                              divMode === "TOWER" ? "#F59E0B" : "#38BDF8"
                            }`,
                          }}
                        >
                          {divMode === "TOWER" ? "TRỤ" : "ĐÁNH"}
                        </span>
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
                              border: "1px solid #4E607A",
                              borderRadius: 8,
                              backgroundColor: "#293548",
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
                                backgroundColor: "#334155",
                                borderBottom: "1px solid #4E607A",
                                padding: "6px 10px",
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#FFFFFF",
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
                                  color: "#CBD5E1",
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
                                        boxSizing: "border-box",
                                        height: 36,
                                        padding: "0 10px",
                                        backgroundColor:
                                          slotIdx % 2 === 0 ? "#2D3A4F" : "#293548",
                                        borderBottom:
                                          slotIdx < 6 ? "1px solid #3B4A62" : "none",
                                        fontSize: 12,
                                        color: "#94A3B8",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      #{slotIdx} — Trống
                                    </div>
                                  );
                                }

                                const sect = SECTS[placed.sectCode];
                                const skillDisplay = getSkillDisplay(placed.assignedSkill);
                                const cleanNote = normalizeSlotNote(placed.note);

                                return (
                                  <div
                                    key={slotIdx}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: 8,
                                      minWidth: 0,
                                      boxSizing: "border-box",
                                      ...(cleanNote
                                        ? { minHeight: 48, padding: "5px 10px" }
                                        : { height: 36, padding: "0 10px" }),
                                      borderLeft: `4px solid ${sect.colorHex}`,
                                      borderBottom:
                                        slotIdx < 6 ? "1px solid #3B4A62" : "none",
                                      backgroundColor:
                                        slotIdx % 2 === 0 ? "#2D3A4F" : "#293548",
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
                                      <div
                                        style={{
                                          minWidth: 0,
                                          flex: "1 1 0%",
                                          display: "flex",
                                          flexDirection: "column",
                                          justifyContent: "center",
                                        }}
                                      >
                                        <span
                                          style={{
                                            display: "block",
                                            minWidth: 0,
                                            fontSize: 13,
                                            fontWeight: 600,
                                            color: "#F8FAFC",
                                            whiteSpace: "nowrap",
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            lineHeight: 1.3,
                                          }}
                                        >
                                          {placed.ingameName}
                                        </span>
                                        {cleanNote && (
                                          <div
                                            style={{
                                              display: "block",
                                              minWidth: 0,
                                              fontSize: 10.5,
                                              fontStyle: "italic",
                                              fontWeight: 500,
                                              color: "rgba(252, 211, 77, 0.92)",
                                              whiteSpace: "nowrap",
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              lineHeight: 1.25,
                                              marginTop: 1,
                                            }}
                                          >
                                            ✎ {cleanNote}
                                          </div>
                                        )}
                                      </div>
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
                                            color: "#A5F3FC",
                                            backgroundColor: "rgba(6, 182, 212, 0.24)",
                                            border: "1px solid #22D3EE",
                                            padding: "2px 6px",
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
                                            color: "#FDE68A",
                                            whiteSpace: "nowrap",
                                            flexShrink: 0,
                                            lineHeight: 1.2,
                                          }}
                                        >
                                          (Lead)
                                        </span>
                                      )}
                                      {skillDisplay &&
                                        (skillDisplay.isCustom || !skillDisplay.meta ? (
                                          <span
                                            data-export-nowrap="1"
                                            style={{
                                              fontSize: 11,
                                              fontWeight: 600,
                                              color: "#F1F5F9",
                                              backgroundColor: "rgba(51, 65, 85, 0.65)",
                                              border:
                                                "1.5px dashed rgba(148, 163, 184, 0.75)",
                                              padding: "2px 8px",
                                              borderRadius: 5,
                                              whiteSpace: "nowrap",
                                              flexShrink: 0,
                                              maxWidth: 120,
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              lineHeight: 1.25,
                                            }}
                                          >
                                            {skillDisplay.label}
                                          </span>
                                        ) : (
                                          <span
                                            data-export-nowrap="1"
                                            style={{
                                              fontSize: 11,
                                              fontWeight: 600,
                                              color: skillDisplay.meta.textHex,
                                              background:
                                                skillDisplay.meta.bgGradient ??
                                                skillDisplay.meta.bgRgba,
                                              border: `1.5px solid ${skillDisplay.meta.borderHex}`,
                                              padding: "2px 8px",
                                              borderRadius: 5,
                                              whiteSpace: "nowrap",
                                              flexShrink: 0,
                                              maxWidth: 120,
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              lineHeight: 1.25,
                                            }}
                                          >
                                            {skillDisplay.label}
                                          </span>
                                        ))}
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
                width: 268,
                flex: "0 0 268px",
                flexShrink: 0,
                border: "1px solid #855B27",
                borderRadius: 10,
                backgroundColor: "#262838",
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
                  backgroundColor: "#3B2E1E",
                  borderBottom: "1px solid #855B27",
                  padding: "9px 12px",
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#FDE68A",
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
                      color: "#FEF3C7",
                      backgroundColor: "rgba(217, 119, 6, 0.35)",
                      border: "1px solid #F59E0B",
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
                  <div style={{ fontSize: 12, color: "#94A3B8", padding: 8 }}>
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
                          backgroundColor: "#2F3448",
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
                              color: "#94A3B8",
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
                              fontWeight: 600,
                              color: "#F8FAFC",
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
                                color: "#FDE68A",
                                backgroundColor: "rgba(217, 119, 6, 0.30)",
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
                                color: "#A5F3FC",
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
              border: "1px solid #475569",
              borderRadius: 8,
              backgroundColor: "#243247",
              padding: "10px 14px",
              fontSize: 13,
              color: "#F1F5F9",
              lineHeight: 1.4,
            }}
          >
            <strong style={{ color: "#93C5FD" }}>Ghi chú chung:</strong> {globalNotes.trim()}
          </div>
        )}
      </div>
    );
  }
);

export default FormationExportCanvas;

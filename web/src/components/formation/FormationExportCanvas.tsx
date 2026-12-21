"use client";

import React, { forwardRef } from "react";
import { toPng } from "html-to-image";
import { SECTS, TEAM_RULES } from "@shared/constants";
import { FormationDivisionConfig } from "@shared/divisionConfig";
import { normalizeToVanSkill } from "@shared/validation";
import { EventDetailDto, PlacedSlotState, PoolPlayerView } from "./types";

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
  return toPng(container, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: "#0c0f18",
  });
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

    const totalTeams = layout.reduce((sum, d) => sum + d.teams.length, 0);
    const isBc = event.event_type === "BANG_CHIEN";

    return (
      <div
        ref={ref}
        style={{
          position: "fixed",
          left: -99999,
          top: 0,
          width: 1560,
          pointerEvents: "none",
          backgroundColor: "#0c0f18",
          color: "#f3f4f6",
          padding: 28,
          fontFamily: "inherit",
        }}
      >
        {/* Header gọn */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderBottom: "2px solid #272e45",
            paddingBottom: 16,
            marginBottom: 20,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  backgroundColor: isBc ? "#9f1239" : "#b45309",
                  color: "#fff",
                  fontSize: 13,
                  fontWeight: 700,
                  padding: "4px 10px",
                  borderRadius: 6,
                }}
              >
                {isBc ? "BANG CHIẾN" : "SCRIM"}
              </span>
              <span style={{ fontSize: 14, color: "#9ca3af", fontWeight: 600 }}>
                {guildName}
              </span>
            </div>
            <div
              style={{
                fontSize: 26,
                fontWeight: 700,
                color: "#ffffff",
                marginTop: 6,
              }}
            >
              {event.title}
            </div>
          </div>

          <div style={{ textAlign: "right", fontSize: 14, color: "#cbd5e1" }}>
            <div>
              Giờ đánh:{" "}
              <strong style={{ color: "#ffffff" }}>
                {formatVnDateTime(event.start_time)}
              </strong>
            </div>
            <div style={{ marginTop: 4 }}>
              Bố cục:{" "}
              <strong style={{ color: "#ffffff" }}>
                {layout.length} Đoàn • {totalTeams} Team
              </strong>{" "}
              | Đã xếp:{" "}
              <strong style={{ color: "#34d399" }}>
                {slots.length}/{totalRegistered}
              </strong>
            </div>
          </div>
        </div>

        {/* Thân bảng 2 vùng: Trái ~80% (Đoàn/Team), Phải ~20% (Cột DỰ BỊ) */}
        <div style={{ display: "flex", alignItems: "stretch", gap: 18 }}>
          <div style={{ flex: showReserveColumn ? "1 1 80%" : "1 1 100%", minWidth: 0 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {layout.map((division) => {
                const dpsSummary = [
                  ...division.requiredDps.map(
                    (r) =>
                      `Bắt buộc ${r.count} ${SECTS[r.sectCode].shortName}/${
                        r.scope === "PER_TEAM" ? "Team" : "Đoàn"
                      }`
                  ),
                  ...division.preferredDps.map(
                    (r) =>
                      `Ưu tiên ${r.count} ${SECTS[r.sectCode].shortName}/${
                        r.scope === "PER_TEAM" ? "Team" : "Đoàn"
                      }`
                  ),
                ].join(" • ");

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
                        backgroundColor: "#192036",
                        borderBottom: "1px solid #262d42",
                        padding: "8px 14px",
                      }}
                    >
                      <div style={{ fontSize: 15, fontWeight: 700, color: "#e2e8f0" }}>
                        Đoàn {division.divisionIndex}: {division.name}
                      </div>
                      {dpsSummary && (
                        <div style={{ fontSize: 12, color: "#93c5fd", fontWeight: 500 }}>
                          {dpsSummary}
                        </div>
                      )}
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
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                backgroundColor: "#161b2c",
                                borderBottom: "1px solid #262d42",
                                padding: "6px 10px",
                                fontSize: 13,
                                fontWeight: 700,
                                color: "#ffffff",
                              }}
                            >
                              <span>{team.name}</span>
                              <span style={{ fontSize: 12, color: "#94a3b8" }}>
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
                                        height: 34,
                                        padding: "0 10px",
                                        borderBottom:
                                          slotIdx < 6 ? "1px solid #1b2134" : "none",
                                        fontSize: 12,
                                        color: "#475569",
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
                                      height: 34,
                                      padding: "0 10px",
                                      borderLeft: `4px solid ${sect.colorHex}`,
                                      borderBottom:
                                        slotIdx < 6 ? "1px solid #1b2134" : "none",
                                      backgroundColor: "#111625",
                                      fontSize: 13,
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 7,
                                        minWidth: 0,
                                      }}
                                    >
                                      <img
                                        src={`/icons/${sect.iconFile}`}
                                        alt={sect.shortName}
                                        width={20}
                                        height={20}
                                        style={{ objectFit: "contain", flexShrink: 0 }}
                                      />
                                      <span
                                        style={{
                                          fontWeight: 600,
                                          color: "#f8fafc",
                                          whiteSpace: "nowrap",
                                          overflow: "hidden",
                                          textOverflow: "ellipsis",
                                        }}
                                      >
                                        {placed.ingameName}
                                      </span>
                                      {placed.isGuest && (
                                        <span
                                          style={{
                                            fontSize: 10,
                                            fontWeight: 700,
                                            color: "#67e8f9",
                                            backgroundColor: "#0e749044",
                                            padding: "1px 4px",
                                            borderRadius: 4,
                                          }}
                                        >
                                          [Scrim]
                                        </span>
                                      )}
                                    </div>

                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: 5,
                                        flexShrink: 0,
                                      }}
                                    >
                                      {placed.isTeamLead && (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            color: "#fcd34d",
                                          }}
                                        >
                                          (Lead)
                                        </span>
                                      )}
                                      {placed.hasMic && (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 600,
                                            color: "#6ee7b7",
                                          }}
                                        >
                                          (mic)
                                        </span>
                                      )}
                                      {shortSkill && (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            fontWeight: 600,
                                            color: "#f9a8d4",
                                            backgroundColor: "#83184344",
                                            padding: "1px 6px",
                                            borderRadius: 4,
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
                flex: "0 0 290px",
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
                  backgroundColor: "#2a2012",
                  borderBottom: "1px solid #3f2f18",
                  padding: "10px 12px",
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#fcd34d",
                }}
              >
                DỰ BỊ ({reserveList.length})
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
                          padding: "5px 8px",
                          borderRadius: 6,
                          borderLeft: `3px solid ${sect.colorHex}`,
                          backgroundColor: "#0e111a",
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <span style={{ color: "#64748b", fontSize: 11, width: 18 }}>
                            {idx + 1}.
                          </span>
                          <img
                            src={`/icons/${sect.iconFile}`}
                            alt={sect.shortName}
                            width={17}
                            height={17}
                            style={{ objectFit: "contain", flexShrink: 0 }}
                          />
                          <span
                            style={{
                              fontWeight: 600,
                              color: "#f1f5f9",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {player.ingameName}
                          </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
                          <span style={{ fontSize: 11, color: sect.colorHex, fontWeight: 700 }}>
                            {sect.shortName}
                          </span>
                          {player.isGuest && (
                            <span style={{ fontSize: 10, color: "#67e8f9", fontWeight: 700 }}>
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
              marginTop: 18,
              border: "1px solid #262d42",
              borderRadius: 8,
              backgroundColor: "#131828",
              padding: "10px 14px",
              fontSize: 13,
              color: "#e2e8f0",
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

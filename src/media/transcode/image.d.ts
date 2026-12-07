/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export declare function imageToWebp(image: unknown, options: Record<string, unknown>): Promise<{
    buffer: Buffer;
    isAnimated: boolean;
    isVideo?: boolean;
}>;

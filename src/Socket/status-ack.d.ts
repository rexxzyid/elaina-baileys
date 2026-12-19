export declare function attachStatusAckHandler(
    ws: any,
    sendAck: (node: any) => Promise<unknown> | unknown,
    logger?: any,
    describeNode?: (node: any) => unknown
): () => void;

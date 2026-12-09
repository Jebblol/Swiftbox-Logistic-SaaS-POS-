import crypto from 'node:crypto';
import {
  SQSClient,
  SendMessageCommand,
  ReceiveMessageCommand,
  DeleteMessageCommand,
} from '@aws-sdk/client-sqs';

export type QueueName =
  | 'scan-upload-queue'
  | 'vendor-sync-queue'
  | 'vendor-sync-dlq';

export interface SqsEnvelope<T = any> {
  messageId: string;
  queueName: QueueName;
  body: T;
  receiveCount: number;
  enqueuedAt: string;
  lastError?: string;
}

interface QueueStats {
  totalEnqueued: number;
  totalProcessed: number;
  totalMovedToDlq: number;
}

const localQueues: Record<QueueName, SqsEnvelope[]> = {
  'scan-upload-queue': [],
  'vendor-sync-queue': [
    {
      messageId: 'msg-seed-v101',
      queueName: 'vendor-sync-queue',
      body: {
        trackingId: 'SBX-JKT-260102',
        vendorId: 'SHOPEE-EXPRESS-PARTNER',
        vendorOrderRef: 'SHP-7731904',
        status: 'OUT_FOR_DELIVERY',
        updatedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
      },
      receiveCount: 0,
      enqueuedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
    },
    {
      messageId: 'msg-seed-v102',
      queueName: 'vendor-sync-queue',
      body: {
        trackingId: 'SBX-JKT-260103',
        vendorId: 'BLIBLI-BES',
        vendorOrderRef: 'BLI-5501928',
        status: 'ARRIVED_AT_DC',
        updatedAt: new Date(Date.now() - 18 * 60_000).toISOString(),
      },
      receiveCount: 0,
      enqueuedAt: new Date(Date.now() - 18 * 60_000).toISOString(),
    },
    {
      messageId: 'msg-seed-v103',
      queueName: 'vendor-sync-queue',
      body: {
        trackingId: 'SBX-JKT-260104',
        vendorId: 'TOKOPEDIA-3PL',
        vendorOrderRef: 'TKP-9948519',
        status: 'OUT_FOR_DELIVERY',
        updatedAt: new Date(Date.now() - 14 * 60_000).toISOString(),
      },
      receiveCount: 0,
      enqueuedAt: new Date(Date.now() - 14 * 60_000).toISOString(),
    },
  ],
  'vendor-sync-dlq': [],
};

const queueStats: Record<QueueName, QueueStats> = {
  'scan-upload-queue': { totalEnqueued: 0, totalProcessed: 0, totalMovedToDlq: 0 },
  'vendor-sync-queue': { totalEnqueued: 3, totalProcessed: 0, totalMovedToDlq: 0 },
  'vendor-sync-dlq': { totalEnqueued: 1, totalProcessed: 0, totalMovedToDlq: 0 },
};

let sqsAvailable = true;

export function setSimulatedSqsAvailability(available: boolean) {
  sqsAvailable = available;
}

export function isSqsHealthy(): boolean {
  return sqsAvailable;
}

const useAwsSqs = process.env.QUEUE_DRIVER === 'sqs';
const sqsClient = useAwsSqs
  ? new SQSClient({ region: process.env.AWS_REGION || 'ap-southeast-3' })
  : null;

function getQueueUrl(queueName: QueueName): string {
  const envMap: Record<QueueName, string | undefined> = {
    'scan-upload-queue': process.env.SQS_SCAN_UPLOAD_URL,
    'vendor-sync-queue': process.env.SQS_VENDOR_SYNC_URL,
    'vendor-sync-dlq': process.env.SQS_VENDOR_DLQ_URL,
  };
  return envMap[queueName] || '';
}

export async function enqueueMessage<T>(
  queueName: QueueName,
  payload: T
): Promise<SqsEnvelope<T>> {
  if (!sqsAvailable) {
    const err = new Error('SQS queue endpoint temporarily unreachable');
    (err as any).code = 'SERVICE_UNAVAILABLE';
    throw err;
  }

  const envelope: SqsEnvelope<T> = {
    messageId: crypto.randomUUID(),
    queueName,
    body: payload,
    receiveCount: 0,
    enqueuedAt: new Date().toISOString(),
  };

  if (useAwsSqs && sqsClient && getQueueUrl(queueName)) {
    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: getQueueUrl(queueName),
        MessageBody: JSON.stringify(payload),
      })
    );
  } else {
    localQueues[queueName].push(envelope);
  }

  queueStats[queueName].totalEnqueued += 1;
  return envelope;
}

export async function receiveMessages<T = any>(
  queueName: QueueName,
  maxMessages = 20
): Promise<Array<SqsEnvelope<T> & { receiptHandle?: string }>> {
  if (useAwsSqs && sqsClient && getQueueUrl(queueName)) {
    const resp = await sqsClient.send(
      new ReceiveMessageCommand({
        QueueUrl: getQueueUrl(queueName),
        MaxNumberOfMessages: Math.min(maxMessages, 10),
        WaitTimeSeconds: 1,
      })
    );
    return (resp.Messages || []).map((m) => ({
      messageId: m.MessageId || crypto.randomUUID(),
      queueName,
      body: JSON.parse(m.Body || '{}') as T,
      receiveCount: 1,
      enqueuedAt: new Date().toISOString(),
      receiptHandle: m.ReceiptHandle,
    }));
  }

  const slice = localQueues[queueName].slice(0, maxMessages);
  for (const item of slice) {
    item.receiveCount += 1;
  }
  return slice;
}

export async function ackMessage(
  queueName: QueueName,
  messageId: string,
  receiptHandle?: string
): Promise<void> {
  if (useAwsSqs && sqsClient && receiptHandle && getQueueUrl(queueName)) {
    await sqsClient.send(
      new DeleteMessageCommand({
        QueueUrl: getQueueUrl(queueName),
        ReceiptHandle: receiptHandle,
      })
    );
  } else {
    const idx = localQueues[queueName].findIndex((m) => m.messageId === messageId);
    if (idx !== -1) {
      localQueues[queueName].splice(idx, 1);
    }
  }
  queueStats[queueName].totalProcessed += 1;
}

export async function moveMessageToDlq(
  sourceQueue: QueueName,
  messageId: string,
  reason: string
): Promise<SqsEnvelope | null> {
  const idx = localQueues[sourceQueue].findIndex((m) => m.messageId === messageId);
  if (idx === -1) return null;

  const [item] = localQueues[sourceQueue].splice(idx, 1);
  item.queueName = 'vendor-sync-dlq';
  item.lastError = reason;
  localQueues['vendor-sync-dlq'].unshift(item);

  queueStats[sourceQueue].totalMovedToDlq += 1;
  queueStats['vendor-sync-dlq'].totalEnqueued += 1;
  return item;
}

export function getAllQueuesSnapshot() {
  return {
    driver: useAwsSqs ? 'AWS SQS (ap-southeast-3)' : 'Observable Local SQS Emulator',
    healthy: sqsAvailable,
    queues: (['scan-upload-queue', 'vendor-sync-queue', 'vendor-sync-dlq'] as QueueName[]).map(
      (name) => ({
        name,
        depth: localQueues[name].length,
        stats: queueStats[name],
        messages: localQueues[name].slice(0, 15),
      })
    ),
  };
}

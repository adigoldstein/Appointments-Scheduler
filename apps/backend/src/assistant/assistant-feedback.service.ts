import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AssistantFeedbackRequest, AssistantFeedbackResult } from '@app/shared/types';
import { AssistantFeedbackEntity } from './entities/assistant-feedback.entity';
import { AssistantTraceEntity } from './entities/assistant-trace.entity';

/**
 * The user's rating of one assistant reply. A reply is rated only by the user it was made for, and
 * only if it has a trace (an unknown request and someone else's request are the same 404). Rating the
 * same reply again replaces the earlier rating, so the user may change their mind.
 */
@Injectable()
export class AssistantFeedbackService {
  constructor(
    @InjectRepository(AssistantTraceEntity) private readonly traces: Repository<AssistantTraceEntity>,
    @InjectRepository(AssistantFeedbackEntity) private readonly feedback: Repository<AssistantFeedbackEntity>,
  ) {}

  async save(userId: string, requestId: string, request: AssistantFeedbackRequest): Promise<AssistantFeedbackResult> {
    if (request.rating === 'like' && request.reason !== undefined) {
      throw new BadRequestException('A reason can only be given with a dislike');
    }

    const owned = await this.traces.exists({ where: { requestId, userId } });

    if (!owned) {
      throw new NotFoundException('Reply not found');
    }

    const comment = request.comment?.trim();

    await this.feedback.upsert(
      {
        requestId,
        userId,
        rating: request.rating,
        reason: request.reason ?? null,
        comment: comment ? comment : null,
        updatedAt: new Date(),
      },
      ['requestId'],
    );

    return { status: 'saved' };
  }
}

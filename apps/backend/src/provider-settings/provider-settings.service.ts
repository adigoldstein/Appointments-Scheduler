import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ProviderSettingsResponse } from '@app/shared/types';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../auth/entities/user.entity';
import { CreateProviderSettingsDto } from './dto/create-provider-settings.dto';
import { ProviderSettings } from './entities/provider-settings.entity';

@Injectable()
export class ProviderSettingsService {
  constructor(
    @InjectRepository(ProviderSettings)
    private readonly providerSettingsRepository: Repository<ProviderSettings>,
  ) {}

  async create(
    providerId: string,
    dto: CreateProviderSettingsDto,
  ): Promise<ProviderSettingsResponse> {
    const existing = await this.providerSettingsRepository.findOne({
      where: { providerId },
    });

    if (existing) {
      throw new ConflictException('Provider settings already exist');
    }

    const saved = await this.providerSettingsRepository.save(
      this.providerSettingsRepository.create({ providerId, ...dto }),
    );

    return this.toResponse(saved);
  }

  async update(
    providerId: string,
    dto: CreateProviderSettingsDto,
  ): Promise<ProviderSettingsResponse> {
    const existing = await this.providerSettingsRepository.findOne({
      where: { providerId },
    });

    if (!existing) {
      throw new NotFoundException('Provider settings not found');
    }

    return this.toResponse(await this.providerSettingsRepository.save({ ...existing, ...dto }));
  }

  async getByProviderId(providerId: string): Promise<ProviderSettingsResponse> {
    const settings = await this.providerSettingsRepository.findOne({
      where: { providerId },
    });

    if (!settings) {
      throw new NotFoundException('Provider settings not found');
    }

    return this.toResponse(settings);
  }

  /** The shared API shape (ADR-0008): the entity minus its relation, dates as ISO strings. */
  private toResponse(settings: ProviderSettings): ProviderSettingsResponse {
    return {
      providerId: settings.providerId,
      businessName: settings.businessName,
      clientLabel: settings.clientLabel,
      createdAt: settings.createdAt.toISOString(),
      updatedAt: settings.updatedAt.toISOString(),
    };
  }

  /** The business name of an active Provider; null when the Provider is missing, deactivated or has no settings yet. */
  async findBusinessNameForActiveProvider(providerId: string): Promise<string | null> {
    const settings = await this.providerSettingsRepository
      .createQueryBuilder('settings')
      .innerJoin(User, 'provider', 'provider.id = settings.providerId')
      .where('settings.providerId = :providerId', { providerId })
      .andWhere('provider.deactivatedAt IS NULL')
      .getOne();

    return settings?.businessName ?? null;
  }

  existsForProvider(providerId: string): Promise<boolean> {
    return this.providerSettingsRepository.exists({ where: { providerId } });
  }
}

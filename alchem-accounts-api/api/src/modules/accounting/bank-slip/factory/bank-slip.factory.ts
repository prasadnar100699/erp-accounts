// src/modules/accounting/bank-slip/factory/bank-slip.factory.ts

import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import { IBankSlip } from '../interfaces/bank-slip.interface';

import { BCBSlip } from '../templates/bcb-slip';
import { BBCISlip } from '../templates/bbci-slip';
import { BancobuSlip } from '../templates/bancobu-slip';
import { IBBSlip } from '../templates/ibb-slip';
import { DTBSlip } from '../templates/dtb-slip';
import { CRDBSlip } from '../templates/crdb-slip';
import { ECOBankSlip } from '../templates/ecobank-slip';

type SlipConstructor = new () => IBankSlip;

@Injectable()
export class BankSlipFactory {
  /**
   * Registry keyed by template_uid.
   *
   * Matches Python implementation.
   */
  private readonly registry = new Map<
    string,
    SlipConstructor
  >([
    ['BCB', BCBSlip],
    ['BBCI', BBCISlip],
    ['BANCOBU', BancobuSlip],
    ['IBB', IBBSlip],
    ['DTB', DTBSlip],
    ['CRDB', CRDBSlip],
    ['ECOBANK', ECOBankSlip],
  ]);

  private readonly modulePathMap: Record<string, string> = {
    bcb_slip: 'BCB',
    'bcb-slip': 'BCB',
    ibb_slip: 'IBB',
    'ibb-slip': 'IBB',
    crdb_slip: 'CRDB',
    'crdb-slip': 'CRDB',
    ecobank_slip: 'ECOBANK',
    'ecobank-slip': 'ECOBANK',
    dtb_slip: 'DTB',
    'dtb-slip': 'DTB',
    bbci_slip: 'BBCI',
    'bbci-slip': 'BBCI',
    bancobu_slip: 'BANCOBU',
    'bancobu-slip': 'BANCOBU',
  };

  private readonly legacyTemplateMap: Record<string, string> = {
    template_0001: 'BCB',
    template_0002: 'IBB',
    template_0003: 'CRDB',
    template_0004: 'ECOBANK',
    template_0005: 'DTB',
    template_0006: 'BBCI',
    template_0007: 'BANCOBU',
  };

  /**
   * Register new template at runtime.
   */
  register(
    templateUid: string,
    ctor: SlipConstructor,
  ): void {
    this.registry.set(
      templateUid.toUpperCase(),
      ctor,
    );
  }

  /**
   * Resolve template by template_uid.
   *
   * Example:
   * BCB
   * BBCI
   * CRDB
   */
  getTemplate(
    templateUid: string,
  ): IBankSlip {
    if (!templateUid) {
      throw new BadRequestException(
        'template_uid is required',
      );
    }

    const originalUid = templateUid.trim().toLowerCase();
    const normalizedUid = originalUid.replace(/_/g, '-');

    const moduleKey = normalizedUid
      .split('.')
      .pop()
      ?.replace(/\.py$/, '')
      .trim() || normalizedUid;

    const mappedUid =
      this.legacyTemplateMap[originalUid] ||
      this.legacyTemplateMap[normalizedUid] ||
      this.modulePathMap[normalizedUid] ||
      this.modulePathMap[originalUid] ||
      this.modulePathMap[moduleKey] ||
      templateUid.toUpperCase();

    const ctor = this.registry.get(
      mappedUid,
    );

    if (!ctor) {
      throw new BadRequestException(
        `Unsupported template: ${templateUid}`,
      );
    }

    return new ctor();
  }

  /**
   * Check supported templates.
   */
  getSupportedTemplates(): string[] {
    return [...this.registry.keys()];
  }

  /**
   * Convenience helper.
   */
  hasTemplate(
    templateUid: string,
  ): boolean {
    return this.registry.has(
      templateUid.toUpperCase(),
    );
  }
}
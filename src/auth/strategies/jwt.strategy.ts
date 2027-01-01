import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { config } from '../../config.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { papelPrincipal } from '../papel-principal.js';

export interface JwtPayload {
  id: number;
  nome: string;
  email: string;
  permissoes: string[];
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (req) =>
          req?.cookies?.imper_token ||
          ExtractJwt.fromAuthHeaderAsBearerToken()(req),
      ]),
      ignoreExpiration: false,
      secretOrKey: config.jwtSecret,
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.id },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }
    if (!user.ativo) {
      throw new UnauthorizedException(
        'Usuário inativo. Contate o administrador para ativar sua conta.',
      );
    }

    const userPapeis = await this.prisma.usuarioPapel.findMany({
      where: { userId: user.id },
      include: {
        papel: {
          include: { permissoes: { include: { permissao: true } } },
        },
      },
    });

    const permissoes = new Set<string>();
    for (const up of userPapeis) {
      for (const pp of up.papel.permissoes) {
        permissoes.add(pp.permissao.chave);
      }
    }

    return {
      id: user.id,
      nome: user.nome,
      email: user.email,
      papel: papelPrincipal(userPapeis) ?? 'ATENDIMENTO',
      papeis: userPapeis.map((up) => up.papel.nome),
      permissoes: Array.from(permissoes),
    };
  }
}

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AgendamentoModule } from './agendamentos/agendamento.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AtendimentoModule } from './atendimentos/atendimento.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogosModule } from './catalogos/catalogos.module.js';
import { ChecklistModule } from './checklist/checklist.module.js';
import { CommonModule } from './common/common.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DisponibilidadeModule } from './disponibilidade/disponibilidade.module.js';
import { EmailModule } from './email/email.module.js';
import { EpisModule } from './epis/epis.module.js';
import { EquipamentosModule } from './equipamentos/equipamentos.module.js';
import { ExecucaoModule } from './execucao/execucao.module.js';
import { ListasComprasModule } from './listas-compras/listas-compras.module.js';
import { ManutencoesModule } from './manutencoes/manutencoes.module.js';
import { ManutencoesVeiculosModule } from './manutencoes-veiculos/manutencoes-veiculos.module.js';
import { MateriaisModule } from './materiais/materiais.module.js';
import { NotificacoesModule } from './notificacoes/notificacoes.module.js';
import { ObrasModule } from './obras/obras.module.js';
import { OrcamentoVocabularioModule } from './orcamento-vocabulario/orcamento-vocabulario.module.js';
import { OrcamentosModule } from './orcamentos/orcamentos.module.js';
import { PortalModule } from './portal/portal.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PublicoModule } from './publico/publico.module.js';
import { RbacModule } from './rbac/rbac.module.js';
import { RetiradasKitModule } from './retiradas-kit/retiradas-kit.module.js';
import { SeparacaoModule } from './separacao/separacao.module.js';
import { ServicosAdminModule } from './servicos-admin/servicos-admin.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';
import { VeiculosModule } from './veiculos/veiculos.module.js';
import { VisitasModule } from './visitas/visitas.module.js';
import { WhatsAppService } from './whatsapp/whatsapp.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    CommonModule,
    AuthModule,
    CatalogosModule,
    DashboardModule,
    AtendimentoModule,
    AgendamentoModule,
    EquipamentosModule,
    EpisModule,
    ManutencoesModule,
    ManutencoesVeiculosModule,
    ListasComprasModule,
    MateriaisModule,
    ObrasModule,
    OrcamentoVocabularioModule,
    OrcamentosModule,
    NotificacoesModule,
    PortalModule,
    PublicoModule,
    RbacModule,
    RetiradasKitModule,
    UsuariosModule,
    DisponibilidadeModule,
    ExecucaoModule,
    ChecklistModule,
    SeparacaoModule,
    ServicosAdminModule,
    VisitasModule,
    VeiculosModule,
    EmailModule,
  ],
  controllers: [AppController],
  providers: [AppService, WhatsAppService],
})
export class AppModule {}

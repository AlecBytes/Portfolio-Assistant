import knowledge from '../../../examples/demo/knowledge-base.json' with { type: 'json' };
import '../../../src/ui/define.js';

const assistant = document.querySelector('portfolio-assistant');
if (assistant) assistant.knowledge = knowledge;

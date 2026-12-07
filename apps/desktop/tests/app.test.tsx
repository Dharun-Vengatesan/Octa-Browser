import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from '../src/App';

describe('OCTA Desktop App Shell', () => {
  it('renders OCTA branding, tab bar, address bar, and homepage in preview mode', () => {
    render(<App />);

    expect(screen.getAllByText('OCTA').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Omni-Contextual Technology Assistant')).toBeInTheDocument();
    expect(screen.getByLabelText('Address or search bar')).toHaveValue('octa://home');
    expect(screen.getByLabelText('Home search or URL')).toBeInTheDocument();
    expect(screen.getByText('Privacy Guard')).toBeInTheDocument();
  });

  it('navigates between internal OCTA views via shell controls', async () => {
    render(<App />);

    fireEvent.click(screen.getByLabelText('Settings'));
    expect(await screen.findByText('OCTA Settings')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Home'));
    expect(await screen.findByText('Omni-Contextual Technology Assistant')).toBeInTheDocument();
  });
});
